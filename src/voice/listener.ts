// Continuous listening in the page: wake word, then capture of one utterance that ends on its own.
// Audio is processed locally, frame by frame (80 ms at 16 kHz); nothing leaves the machine here.
import * as ort from "onnxruntime-web/wasm";
import { DEFAULT_ENDPOINT, Endpointer, encodeWav } from "./endpointing";
import { OpenWakeWord } from "./openwakeword";
import { SileroVad } from "./silero";

export interface ListenerEvents {
  /** The wake word was heard: an utterance is now being captured. */
  onWake(): void;
  /** One utterance, ready to transcribe (16 kHz mono WAV). */
  onUtterance(wav: Blob): void;
  /** The capture ended without anything worth transcribing. */
  onEmpty(): void;
}

export interface ListenerStatus {
  vad: boolean;
  wakeword: string | null;
}

const WAKE_THRESHOLD = 0.5;
/** After a detection, ignore the wake word for a moment (its tail would trigger again). */
const WAKE_COOLDOWN_MS = 1500;
/** Frames waiting to be processed; beyond this the oldest are dropped rather than lagging behind. */
const MAX_BACKLOG = 12;

const fetchModel = async (api: string, name: string) => {
  const r = await fetch(`${api}/model/${name}`);
  if (!r.ok) throw new Error(`model ${name}: HTTP ${r.status}`);
  return r.arrayBuffer();
};

export class VoiceListener {
  /** Wake word armed: when false, only explicit captures are processed. */
  armed = false;
  /** Set while the assistant thinks or speaks: the wake word is ignored. */
  paused = false;

  private capturing: { frames: Float32Array[]; endpointer: Endpointer } | null = null;
  private queue: Float32Array[] = [];
  private busy = false;
  private lastWake = 0;
  private stopped = false;

  private constructor(
    readonly stream: MediaStream,
    private readonly context: AudioContext,
    private readonly vad: SileroVad,
    private readonly wake: OpenWakeWord | null,
    private readonly events: ListenerEvents,
  ) {}

  get hasWakeWord(): boolean {
    return this.wake !== null;
  }

  /**
   * Opens the microphone and loads the models served by the relay. Returns null when the
   * voice-activity model is not installed (the caller then falls back to manual recording).
   */
  static async create(api: string, events: ListenerEvents): Promise<VoiceListener | null> {
    const status = (await (await fetch(`${api}/status`)).json()).listening as ListenerStatus | undefined;
    if (!status?.vad) return null;
    // The WebAssembly runtime is served by the relay; one thread is plenty for these small models.
    ort.env.wasm.wasmPaths = `${api}/ort/`;
    ort.env.wasm.numThreads = 1;
    const vad = await SileroVad.load(await fetchModel(api, "vad/silero_vad.onnx"));
    const wake = status.wakeword
      ? await OpenWakeWord.load({
          melspectrogram: await fetchModel(api, "wakeword/melspectrogram.onnx"),
          embedding: await fetchModel(api, "wakeword/embedding_model.onnx"),
          model: await fetchModel(api, `wakeword/${status.wakeword}`),
        })
      : null;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
    });
    // A 16 kHz context: the browser resamples the microphone for us.
    const context = new AudioContext({ sampleRate: 16_000 });
    await context.audioWorklet.addModule("/pcm-worklet.js");
    const node = new AudioWorkletNode(context, "pcm-frames");
    context.createMediaStreamSource(stream).connect(node);
    const listener = new VoiceListener(stream, context, vad, wake, events);
    node.port.onmessage = (e: MessageEvent<Float32Array>) => listener.push(e.data);
    return listener;
  }

  /** Starts capturing an utterance now (a click, or right after the wake word). */
  capture() {
    this.vad.reset();
    this.capturing = { frames: [], endpointer: new Endpointer(DEFAULT_ENDPOINT) };
  }

  /** Ends the capture now and delivers what was said so far. */
  finish() {
    const c = this.capturing;
    if (!c) return;
    this.capturing = null;
    if (c.endpointer.heardSpeech) this.deliver(c.frames);
    else this.events.onEmpty();
  }

  /** Drops the capture in progress. */
  cancel() {
    this.capturing = null;
  }

  /** Releases the microphone for good. */
  stop() {
    this.stopped = true;
    this.capturing = null;
    this.queue = [];
    this.stream.getTracks().forEach((t) => t.stop());
    void this.context.close().catch(() => {});
  }

  private push(frame: Float32Array) {
    if (this.stopped) return;
    this.queue.push(frame);
    if (this.queue.length > MAX_BACKLOG) this.queue.splice(0, this.queue.length - MAX_BACKLOG);
    if (!this.busy) void this.drain();
  }

  private async drain() {
    this.busy = true;
    try {
      for (let frame = this.queue.shift(); frame && !this.stopped; frame = this.queue.shift())
        await this.process(frame);
    } catch (err) {
      console.error("voice listener:", err);
    } finally {
      this.busy = false;
    }
  }

  private async process(frame: Float32Array) {
    const c = this.capturing;
    if (c) {
      c.frames.push(frame);
      const verdict = c.endpointer.feed(await this.vad.process(frame));
      if (verdict === "continue" || this.capturing !== c) return;
      this.capturing = null;
      if (verdict === "end") this.deliver(c.frames);
      else this.events.onEmpty();
      return;
    }
    if (!this.wake || !this.armed || this.paused) return;
    const score = await this.wake.process(frame);
    if (score < WAKE_THRESHOLD || Date.now() - this.lastWake < WAKE_COOLDOWN_MS) return;
    this.lastWake = Date.now();
    this.capture();
    this.events.onWake();
  }

  private deliver(frames: Float32Array[]) {
    const samples = new Float32Array(frames.reduce((n, f) => n + f.length, 0));
    frames.reduce((offset, f) => (samples.set(f, offset), offset + f.length), 0);
    this.events.onUtterance(new Blob([encodeWav(samples)], { type: "audio/wav" }));
  }
}

// Streaming wake-word detection: a TypeScript port of openWakeWord's pipeline
// (mel spectrogram → embeddings → classifier), faithful to `openwakeword/utils.py::AudioFeatures`.
// Everything runs locally, in the page.
import * as ort from "onnxruntime-web/wasm";

export interface WakeWordModels {
  melspectrogram: ArrayBuffer;
  embedding: ArrayBuffer;
  model: ArrayBuffer;
}

export const WAKE_FRAME = 1280; // 80 ms at 16 kHz
const MEL_CONTEXT = 160 * 3; // extra samples for the mel-spectrogram window
const MEL_WINDOW = 76; // mel frames per embedding
const MEL_STEP = 8; // mel frames produced by 80 ms
const FEATURE_WINDOW = 16; // embeddings per prediction
const MAX_MEL = 10 * 97;
const MAX_FEATURES = 120;
/** openWakeWord ignores the first predictions after a reset (false positives). */
const WARMUP_PREDICTIONS = 5;

export class OpenWakeWord {
  private raw = new Float32Array(0);
  private mel: Float32Array[] = [];
  private features: Float32Array[] = [];
  private predictions = 0;

  private constructor(
    private readonly melSession: ort.InferenceSession,
    private readonly embSession: ort.InferenceSession,
    private readonly modelSession: ort.InferenceSession,
  ) {}

  static async load(models: WakeWordModels): Promise<OpenWakeWord> {
    const opts: ort.InferenceSession.SessionOptions = { executionProviders: ["wasm"] };
    const engine = new OpenWakeWord(
      await ort.InferenceSession.create(models.melspectrogram, opts),
      await ort.InferenceSession.create(models.embedding, opts),
      await ort.InferenceSession.create(models.model, opts),
    );
    await engine.reset();
    return engine;
  }

  /** Resets the state as openWakeWord does: buffers pre-filled with faint noise. */
  async reset(): Promise<void> {
    this.raw = new Float32Array(0);
    this.mel = Array.from({ length: MEL_WINDOW }, () => new Float32Array(32).fill(1));
    const noise = new Float32Array(16_000 * 4);
    for (let i = 0; i < noise.length; i++) noise[i] = Math.round((Math.random() * 2 - 1) * 1000);
    this.features = await this.embeddingsOf(noise);
    this.predictions = 0;
  }

  /** Processes one frame of 1280 samples in [-1, 1] and returns the activation score (0–1). */
  async process(frame: Float32Array): Promise<number> {
    if (frame.length !== WAKE_FRAME) throw new Error(`a frame of ${WAKE_FRAME} samples is expected`);
    const int16Scale = new Float32Array(WAKE_FRAME);
    for (let i = 0; i < WAKE_FRAME; i++) int16Scale[i] = Math.round(frame[i] * 32767);

    const merged = new Float32Array(this.raw.length + WAKE_FRAME);
    merged.set(this.raw);
    merged.set(int16Scale, this.raw.length);
    this.raw = merged.slice(-(16_000 * 10));

    const window = this.raw.slice(-(WAKE_FRAME + MEL_CONTEXT));
    this.mel.push(...(await this.melspectrogram(window)));
    if (this.mel.length > MAX_MEL) this.mel = this.mel.slice(-MAX_MEL);

    const melWindow = this.mel.slice(-MEL_WINDOW);
    if (melWindow.length === MEL_WINDOW) {
      this.features.push(...(await this.embed([melWindow])));
      if (this.features.length > MAX_FEATURES) this.features = this.features.slice(-MAX_FEATURES);
    }

    const score = await this.classify();
    this.predictions++;
    return this.predictions <= WARMUP_PREDICTIONS ? 0 : score;
  }

  private async melspectrogram(int16Samples: Float32Array): Promise<Float32Array[]> {
    const input = new ort.Tensor("float32", int16Samples, [1, int16Samples.length]);
    const out = await this.melSession.run({ [this.melSession.inputNames[0]]: input });
    const data = out[this.melSession.outputNames[0]].data as Float32Array;
    const rows: Float32Array[] = [];
    for (let f = 0; f < data.length / 32; f++) {
      const row = new Float32Array(32);
      for (let k = 0; k < 32; k++) row[k] = data[f * 32 + k] / 10 + 2;
      rows.push(row);
    }
    return rows;
  }

  private async embed(windows: Float32Array[][]): Promise<Float32Array[]> {
    const batch = new Float32Array(windows.length * MEL_WINDOW * 32);
    windows.forEach((w, b) => w.forEach((row, r) => batch.set(row, (b * MEL_WINDOW + r) * 32)));
    const input = new ort.Tensor("float32", batch, [windows.length, MEL_WINDOW, 32, 1]);
    const out = await this.embSession.run({ [this.embSession.inputNames[0]]: input });
    const data = out[this.embSession.outputNames[0]].data as Float32Array;
    return windows.map((_, b) => data.slice(b * 96, (b + 1) * 96));
  }

  private async embeddingsOf(int16Audio: Float32Array): Promise<Float32Array[]> {
    const mel = await this.melspectrogram(int16Audio);
    const windows: Float32Array[][] = [];
    for (let end = MEL_WINDOW; end <= mel.length; end += MEL_STEP) windows.push(mel.slice(end - MEL_WINDOW, end));
    return windows.length ? this.embed(windows) : [];
  }

  private async classify(): Promise<number> {
    const recent = this.features.slice(-FEATURE_WINDOW);
    if (recent.length < FEATURE_WINDOW) return 0;
    const data = new Float32Array(FEATURE_WINDOW * 96);
    recent.forEach((f, i) => data.set(f, i * 96));
    const input = new ort.Tensor("float32", data, [1, FEATURE_WINDOW, 96]);
    const out = await this.modelSession.run({ [this.modelSession.inputNames[0]]: input });
    const scores = out[this.modelSession.outputNames[0]].data as Float32Array;
    return scores[scores.length - 1] ?? 0;
  }
}

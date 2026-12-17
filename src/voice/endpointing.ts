// Decides when an utterance is over, from the speech probability of each audio frame. Pure: no audio, no timers.

export interface EndpointOptions {
  /** Duration of one frame. */
  frameMs: number;
  /** Probability above which a frame counts as speech. */
  speechThreshold: number;
  /** Silence after speech that ends the utterance. */
  endSilenceMs: number;
  /** Hard limit on the length of an utterance. */
  maxUtteranceMs: number;
  /** Less speech than this is noise, not an utterance. */
  minSpeechMs: number;
  /** Give up when nobody speaks for this long. */
  noSpeechTimeoutMs: number;
}

export const DEFAULT_ENDPOINT: EndpointOptions = {
  frameMs: 80,
  speechThreshold: 0.5,
  endSilenceMs: 800,
  maxUtteranceMs: 20_000,
  minSpeechMs: 240,
  noSpeechTimeoutMs: 7_000,
};

/** "continue": keep listening; "end": the utterance is complete; "empty": nothing worth transcribing was said. */
export type EndpointVerdict = "continue" | "end" | "empty";

export class Endpointer {
  private speechMs = 0;
  private silenceMs = 0;
  private totalMs = 0;

  constructor(private readonly opts: EndpointOptions = DEFAULT_ENDPOINT) {}

  /** Feeds the speech probability of the next frame. */
  feed(probability: number): EndpointVerdict {
    const { frameMs, speechThreshold, endSilenceMs, maxUtteranceMs, minSpeechMs, noSpeechTimeoutMs } = this.opts;
    this.totalMs += frameMs;
    if (probability >= speechThreshold) {
      this.speechMs += frameMs;
      this.silenceMs = 0;
    } else {
      this.silenceMs += frameMs;
    }
    const spoke = this.speechMs >= minSpeechMs;
    if (!spoke && this.totalMs >= noSpeechTimeoutMs) return "empty";
    if (spoke && this.silenceMs >= endSilenceMs) return "end";
    if (this.totalMs >= maxUtteranceMs) return spoke ? "end" : "empty";
    return "continue";
  }

  /** Whether enough speech was heard so far for the take to be worth transcribing. */
  get heardSpeech(): boolean {
    return this.speechMs >= this.opts.minSpeechMs;
  }
}

/** Encodes mono samples in [-1, 1] as a 16-bit PCM WAV file. */
export function encodeWav(samples: Float32Array, sampleRate = 16_000): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const ascii = (offset: number, text: string) =>
    [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  ascii(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buffer;
}

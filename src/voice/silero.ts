// Silero voice-activity detection (v5/v6), following the official wrapper:
// a recurrent state of shape [2, 1, 128] and 64 samples of context prepended to each block.
import * as ort from "onnxruntime-web/wasm";

const CHUNK = 512; // 32 ms at 16 kHz, the size Silero expects
const CONTEXT = 64;

export class SileroVad {
  private state = new Float32Array(2 * 128);
  private context = new Float32Array(CONTEXT);
  private pending = new Float32Array(0);
  private readonly sr = new ort.Tensor("int64", BigInt64Array.from([16000n]), []);

  private constructor(private readonly session: ort.InferenceSession) {}

  static async load(model: ArrayBuffer): Promise<SileroVad> {
    const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
    for (const name of ["input", "state", "sr"]) {
      if (!session.inputNames.includes(name))
        throw new Error(`Unsupported Silero model: input "${name}" is missing (v5 or v6 required)`);
    }
    return new SileroVad(session);
  }

  reset() {
    this.state = new Float32Array(2 * 128);
    this.context = new Float32Array(CONTEXT);
    this.pending = new Float32Array(0);
  }

  /** Highest speech probability over the frame (processed in blocks of 512 samples). */
  async process(frame: Float32Array): Promise<number> {
    const merged = new Float32Array(this.pending.length + frame.length);
    merged.set(this.pending);
    merged.set(frame, this.pending.length);
    let max = 0;
    let offset = 0;
    for (; offset + CHUNK <= merged.length; offset += CHUNK) {
      max = Math.max(max, await this.runChunk(merged.subarray(offset, offset + CHUNK)));
    }
    this.pending = merged.slice(offset);
    return max;
  }

  private async runChunk(chunk: Float32Array): Promise<number> {
    const input = new Float32Array(CONTEXT + CHUNK);
    input.set(this.context);
    input.set(chunk, CONTEXT);
    const out = await this.session.run({
      input: new ort.Tensor("float32", input, [1, CONTEXT + CHUNK]),
      state: new ort.Tensor("float32", this.state, [2, 1, 128]),
      sr: this.sr,
    });
    this.state = new Float32Array(out["stateN"].data as Float32Array);
    this.context = input.slice(-CONTEXT);
    return (out["output"].data as Float32Array)[0] ?? 0;
  }
}

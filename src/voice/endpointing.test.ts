import { describe, expect, it } from "vitest";
import { DEFAULT_ENDPOINT, Endpointer, encodeWav } from "./endpointing";

const feedAll = (e: Endpointer, probabilities: number[]) => probabilities.map((p) => e.feed(p));
const frames = (ms: number) => Math.round(ms / DEFAULT_ENDPOINT.frameMs);

describe("Endpointer", () => {
  it("ends after enough silence following speech", () => {
    const e = new Endpointer();
    const verdicts = feedAll(e, [...Array(frames(800)).fill(0.9), ...Array(frames(800)).fill(0.05)]);
    expect(verdicts[verdicts.length - 1]).toBe("end");
    expect(verdicts.slice(0, -1).every((v) => v === "continue")).toBe(true);
  });

  it("keeps listening through a short pause", () => {
    const e = new Endpointer();
    const verdicts = feedAll(e, [
      ...Array(frames(400)).fill(0.9),
      ...Array(frames(480)).fill(0),
      ...Array(frames(400)).fill(0.9),
    ]);
    expect(verdicts.every((v) => v === "continue")).toBe(true);
  });

  it("gives up when nobody speaks", () => {
    const e = new Endpointer();
    const verdicts = feedAll(e, Array(frames(7000)).fill(0.02));
    expect(verdicts[verdicts.length - 1]).toBe("empty");
    expect(e.heardSpeech).toBe(false);
  });

  it("ignores a click or a cough shorter than the minimum speech", () => {
    const e = new Endpointer();
    const verdicts = feedAll(e, [0.9, 0.9, ...Array(frames(7000)).fill(0)]);
    expect(verdicts[verdicts.length - 1]).toBe("empty");
  });

  it("cuts an utterance that never stops", () => {
    const e = new Endpointer();
    const verdicts = feedAll(e, Array(frames(20_000)).fill(0.9));
    expect(verdicts[verdicts.length - 1]).toBe("end");
  });
});

describe("encodeWav", () => {
  it("writes a 16 kHz mono 16-bit header and clamps the samples", () => {
    const view = new DataView(encodeWav(new Float32Array([0, 1, -1, 2])));
    expect(view.byteLength).toBe(44 + 8);
    expect(String.fromCharCode(...new Uint8Array(view.buffer, 0, 4))).toBe("RIFF");
    expect(view.getUint32(24, true)).toBe(16_000);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(46, true)).toBe(0x7fff);
    expect(view.getInt16(48, true)).toBe(-0x8000);
    expect(view.getInt16(50, true)).toBe(0x7fff);
  });
});

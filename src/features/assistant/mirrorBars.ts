// "Barres miroir": Aris's voice meter, a mirrored equalizer held inside a circle, low frequencies in the middle and
// high ones towards the edges. Chosen by the director among three variants (design by norval-app).

/** Frequency bands, on a log scale from 80 Hz to 7 kHz. */
export const BANDS = 40;
const bandFreq = (i: number) => 80 * Math.pow(7000 / 80, i / (BANDS - 1));

/** The bands of a live sound (0 to 1), read from an analyser (the microphone, or Aris's voice). */
export function readBands(an: AnalyserNode, buf: Uint8Array<ArrayBuffer>, out: Float32Array) {
  an.getByteFrequencyData(buf);
  const hz = an.context.sampleRate / an.fftSize;
  for (let i = 0; i < BANDS; i++) {
    const a = Math.max(1, Math.floor(bandFreq(Math.max(0, i - 0.5)) / hz));
    const b = Math.min(buf.length, Math.max(a + 1, Math.ceil(bandFreq(Math.min(BANDS - 1, i + 0.5)) / hz)));
    let s = 0;
    for (let k = a; k < b; k++) s += buf[k];
    out[i] = Math.min(1, (s / (b - a) / 255) * (1 + (i / BANDS) * 0.9)); // high bands lifted a little
  }
}

/** Bands without sound: a slow breath at rest, a travelling wave while Aris thinks. */
export function quietBands(t: number, thinking: boolean, out: Float32Array) {
  const breath = 0.5 + 0.5 * Math.sin(t * 1.1);
  for (let i = 0; i < BANDS; i++)
    out[i] = thinking
      ? 0.12 + 0.12 * Math.max(0, Math.sin(t * 5 - i * 0.35))
      : (0.05 + 0.09 * breath) * (1 - (i / BANDS) * 0.6) * (0.8 + 0.2 * Math.sin(t * 1.6 + i * 0.5));
}

/** Eases the drawn bands towards the target: fast attack, slower release. */
export function easeBands(cur: Float32Array, want: Float32Array, up = 0.5, down = 0.12) {
  for (let i = 0; i < BANDS; i++) cur[i] += (want[i] - cur[i]) * (want[i] > cur[i] ? up : down);
}

const bandAt = (arr: Float32Array, x: number) => {
  const p = x * (BANDS - 1),
    i = Math.floor(p),
    f = p - i;
  return arr[i] * (1 - f) + arr[Math.min(BANDS - 1, i + 1)] * f;
};

/**
 * Draws the mirrored bars in the square (x, y, S): `compact` for a small button (9 bars), otherwise 21.
 * The bars shorten towards the sides so that they always fit in the circle.
 */
export function drawMirrorBars(
  g: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  S: number,
  arr: Float32Array,
  rgb: string,
  compact = false,
) {
  const n = compact ? 9 : 21,
    w = S * 0.8,
    gap = w / n,
    bw = gap * (compact ? 0.58 : 0.5),
    cy = y0 + S / 2,
    max = S * (compact ? 0.6 : 0.56);
  g.fillStyle = `rgb(${rgb})`;
  for (let i = 0; i < n; i++) {
    const d = Math.abs(i - (n - 1) / 2) / ((n - 1) / 2); // 0 in the middle, 1 at the edge
    const v = bandAt(arr, d * 0.92);
    const edge = Math.sqrt(Math.max(0, 1 - Math.pow((i - (n - 1) / 2) / (n / 2 + 0.5), 2)));
    const h = Math.max(bw, (S * 0.04 + v * max) * edge);
    const x = x0 + (S - w) / 2 + gap * (i + 0.5) - bw / 2;
    g.globalAlpha = 0.4 + 0.6 * Math.min(1, v * 1.5);
    g.beginPath();
    g.roundRect(x, cy - h / 2, bw, h, bw / 2);
    g.fill();
  }
  g.globalAlpha = 1;
}

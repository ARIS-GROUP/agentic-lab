// Audio worklet: slices the microphone signal into fixed frames of 1280 samples (80 ms at 16 kHz)
// and posts them to the page. The audio context it runs in is created at 16 kHz.
class PcmFrames extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Float32Array(1280);
    this.filled = 0;
  }

  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input) return true;
    let offset = 0;
    while (offset < input.length) {
      const n = Math.min(input.length - offset, this.frame.length - this.filled);
      this.frame.set(input.subarray(offset, offset + n), this.filled);
      this.filled += n;
      offset += n;
      if (this.filled === this.frame.length) {
        this.port.postMessage(this.frame.slice());
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor("pcm-frames", PcmFrames);

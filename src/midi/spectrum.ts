/** Zero-padded Hann spectrum. The default periodic window matches the Poly tracker. */
export class Spectrum {
  private real: Float64Array;
  private imag: Float64Array;
  private cos: Float64Array;
  private sin: Float64Array;
  private window: Float64Array;
  private reverse: Uint32Array;

  constructor(size = 8192, frame = size / 2, symmetric = false) {
    if ((size & (size - 1)) !== 0 || frame < 2 || frame > size)
      throw new RangeError("Invalid FFT size or frame length");
    this.real = new Float64Array(size);
    this.imag = new Float64Array(size);
    this.cos = new Float64Array(size / 2);
    this.sin = new Float64Array(size / 2);
    this.window = new Float64Array(frame);
    this.reverse = new Uint32Array(frame);
    for (let i = 0; i < size / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / size);
      this.sin[i] = -Math.sin((2 * Math.PI * i) / size);
    }
    const period = symmetric ? frame - 1 : frame;
    for (let i = 0; i < frame; i++) {
      this.window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / period);
      this.reverse[i] = (this.reverse[i >> 1] >> 1) | ((i & 1) * (size / 2));
    }
  }

  /** Returns reusable scratch. Only bins 0 through bins inclusive hold magnitudes. */
  transform(samples: Float32Array, bins: number) {
    const { real, imag, reverse, window, cos, sin } = this;
    const size = real.length;
    const frame = window.length;
    real.fill(0);
    imag.fill(0);
    for (let i = 0; i < frame; i++) real[reverse[i]] = samples[i] * window[i];
    for (let half = 1; half < size; half *= 2) {
      const step = size / 2 / half;
      for (let base = 0; base < size; base += 2 * half) {
        for (let i = base, p = 0; i < base + half; i++, p += step) {
          const j = i + half;
          const r = cos[p] * real[j] - sin[p] * imag[j];
          const im = sin[p] * real[j] + cos[p] * imag[j];
          real[j] = real[i] - r;
          imag[j] = imag[i] - im;
          real[i] += r;
          imag[i] += im;
        }
      }
    }
    for (let i = 0; i <= bins; i++) {
      real[i] = Math.sqrt(real[i] ** 2 + imag[i] ** 2) * (4 / frame);
    }
    return real;
  }
}

import { hz } from "./notes.ts";
import { Spectrum } from "./spectrum.ts";

// Match scripts/transcription/stretch.py. A string's upper partials sharpen
// as its speaking length shortens. Anchor all ratios at the first partial.
const partialCount = 20;
export const stretchGrid = Float32Array.from(
  { length: 96 },
  (_, i) => 1e-6 * 3000 ** (i / 95),
);
export const tuningGrid = Float32Array.from(
  { length: 101 },
  (_, i) => 2 ** ((i - 50) / 1200),
);
export const partialGrid = Float32Array.from(
  { length: stretchGrid.length * partialCount },
  (_, i) => {
    const B = stretchGrid[Math.floor(i / partialCount)];
    const h = (i % partialCount) + 1;
    return h * Math.sqrt((1 + B * h * h) / (1 + B));
  },
);

function interpolate(power: Float32Array, bin: number) {
  const i = Math.floor(bin);
  return power[i] + (bin - i) * (power[i + 1] - power[i]);
}

export function harmonics(frequency: number, nyquist: number) {
  // At the largest stiffness, h=20 is stretched by a factor of 1.48.
  return Math.min(
    partialCount,
    Math.floor(Math.min(11000, nyquist * 0.64) / frequency),
  );
}

/** Sum the log power of one candidate. Offset indexes a row in partialGrid. */
export function scoreStretch(
  power: Float32Array,
  base: number,
  offset: number,
  count: number,
) {
  let sum = 0;
  for (let k = 0; k < count; k++) {
    sum += interpolate(power, base * partialGrid[offset + k]);
  }
  return sum;
}

/** Score the tuning/stiffness grid. Shared by the worker and TypeGPU benchmark. */
export function searchStretch(
  power: Float32Array,
  binHz: number,
  midi: number,
) {
  const f = hz(Math.round(midi));
  const count = harmonics(f, (power.length - 1) * binHz);
  const first = f / binHz;
  let best = -Infinity;
  let stiffness = 0;
  let cents = 0;
  for (let i = 0; i < stretchGrid.length; i++) {
    const offset = i * partialCount;
    for (let j = 0; j < tuningGrid.length; j++) {
      const base = first * tuningGrid[j];
      const sum = scoreStretch(power, base, offset, count);
      if (sum > best) {
        best = sum;
        stiffness = stretchGrid[i];
        cents = j - 50;
      }
    }
  }
  return { stiffness, cents, score: count > 0 ? best / count : 0 };
}

/** Long windows separate the partials of extended-range bass strings. */
export function stretchFrames(rate: number, midi: number) {
  return Math.round(rate * (Math.round(midi) < 35 ? 0.08 : 0.04));
}

/** One instance per worker and input rate. Only analyze isolated attacks. */
export class Stretch {
  readonly binHz: number;
  readonly frame: number;
  private fft: Spectrum;
  private longFFT?: Spectrum;
  private lowFrame: number;
  private power: Float32Array;

  constructor(rate: number) {
    if (!Number.isFinite(rate) || rate < 8000 || rate > 384000)
      throw new RangeError("Unsupported sample rate");
    this.frame = stretchFrames(rate, 40);
    this.lowFrame = stretchFrames(rate, 30);
    const size = 32768 * 2 ** Math.ceil(Math.log2(rate / 48000));
    this.binHz = rate / size;
    this.power = new Float32Array(size / 2 + 1);
    this.fft = new Spectrum(size, this.frame, true);
  }

  /** The next call reuses the returned log spectrum. */
  spectrum(samples: Float32Array, low = false) {
    if (samples.length < (low ? this.lowFrame : this.frame)) return null;
    if (low && !this.longFFT)
      this.longFFT = new Spectrum(
        2 * (this.power.length - 1),
        this.lowFrame,
        true,
      );
    const { power } = this;
    const magnitudes = (low ? this.longFFT! : this.fft).transform(
      samples,
      power.length - 1,
    );
    let peak = 0;
    for (let i = 0; i < power.length; i++) peak = Math.max(peak, magnitudes[i]);
    if (!Number.isFinite(peak) || peak < 0.0005) return null;
    const gain = 1000 / peak;
    for (let i = 0; i < power.length; i++)
      power[i] = Math.log1p(magnitudes[i] * gain);
    return power;
  }

  fit(samples: Float32Array, midi: number): number | null {
    if (!Number.isFinite(midi) || midi < 20 || midi > 100) return null;
    const power = this.spectrum(samples, Math.round(midi) < 35);
    if (!power) return null;
    // Broadband pick noise can line up with several harmonics by chance.
    // Require the mean bin in the guitar band to sit ~30 dB below the peak.
    const band = Math.min(power.length, Math.floor(11000 / this.binHz));
    let floor = 0;
    for (let i = 0; i < band; i++) floor += power[i];
    if (floor > 3.5 * band) return null;
    const { stiffness, cents } = searchStretch(power, this.binHz, midi);
    // A grid endpoint often means the fit ran out of range. Avoid saving
    // an unusable calibration even when the fundamental itself is clear.
    if (stiffness <= stretchGrid[0] || stiffness >= stretchGrid.at(-1)!)
      return null;
    const f = hz(Math.round(midi));
    const base = (f / this.binHz) * tuningGrid[cents + 50];
    const count = harmonics(f, this.binHz * (power.length - 1));
    const offset = stretchGrid.indexOf(stiffness) * partialCount;
    let supported = 0;
    let contrast = 0;
    for (let k = 1; k < count; k++) {
      const bin = base * partialGrid[offset + k];
      const peak = interpolate(power, bin);
      const left = interpolate(power, bin - base * 0.5);
      const right = interpolate(power, bin + base * 0.5);
      contrast += peak - 0.5 * (left + right);
      if (peak > 1.5 && peak > Math.max(left, right) + 0.6) supported++;
    }
    if (supported < 3) return null;
    // A weak line input may yield a stable pitch but noisy upper partials.
    // Require separation above the gaps between partials relative to hiss in
    // the band just above the search range. Skip this check at low rates.
    const start = Math.ceil(11000 / this.binHz);
    const end = Math.min(power.length, Math.floor(16000 / this.binHz));
    if (end > start) {
      let hiss = 0;
      for (let i = start; i < end; i++) hiss += power[i];
      if (contrast / (count - 1) < (2 * hiss) / (end - start)) return null;
    }
    return stiffness;
  }
}

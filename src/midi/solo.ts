import { createCorrelator } from "./correlator.ts";
import type { Pitch } from "./tracker.ts";

/**
 * Single-string pitch from recent waveform recurrence. Call every 256 samples
 * with 'window' samples oldest first. No FFT grid or pitch quantization.
 */
export class SoloTracker {
  readonly window: number;
  private readonly rate: number;
  private readonly stride: number;
  private readonly correlator;
  private readonly minimum: number;
  private readonly maximum: number;
  private readonly overlap: number;
  private note?: Pitch;
  private pending = 0;
  private confirmations = 0;
  private missed = 0;
  private peak = 0;
  private level = 0;
  private treble = 0;
  private dipAge = Infinity;
  private sincePick = 0;
  private pickAge = Infinity;

  constructor(
    sampleRate: number,
    module?: WebAssembly.Module,
    floorHz?: number,
  ) {
    this.correlator = createCorrelator(module);
    this.stride = Math.max(1, Math.floor(sampleRate / 14500));
    this.rate = sampleRate / this.stride;
    this.minimum = Math.floor(this.rate / 1460);
    // Only extend the lag range for low tunings. Allow half a semitone
    // of detuning and retain two cycles even on an eight-string guitar.
    const floor =
      floorHz && floorHz > 0 ? Math.max(36, Math.min(62, floorHz * 0.97)) : 62;
    this.maximum = Math.min(1022, Math.ceil(this.rate / floor));
    this.window = (this.maximum + 1) * 2 * this.stride > 2048 ? 4096 : 2048;
    this.overlap = Math.ceil(this.rate * 0.007);
  }

  // Measure local spectral support without fitting a whole FFT. The recursive
  // oscillator avoids trigonometric functions in the per-sample loop.
  private power(hz: number, n: number) {
    const { wave } = this.correlator;
    const step = (2 * Math.PI * hz) / this.rate;
    const c = Math.cos(step),
      s = Math.sin(step);
    let x = 1,
      y = 0,
      re = 0,
      im = 0;
    for (let i = 0; i < n; i++) {
      re += x * wave[i];
      im += y * wave[i];
      const next = x * c - y * s;
      y = x * s + y * c;
      x = next;
    }
    return re * re + im * im;
  }

  private resolve(hz: number) {
    // During a bend an open string can ring sympathetically. The combined
    // waveform repeats at a frequency neither string actually plays.
    if (hz > 700 || hz < 120) return hz;
    const cycles = Math.max(2, 1 + Math.floor(hz * 0.007));
    const n = Math.round((cycles * this.rate) / hz);
    const base = this.power(hz, n);
    let dominant = base,
      partial = 1;
    for (let h = 2; h <= 6 && hz * h < 1450; h++) {
      const energy = this.power(hz * h, n);
      if (energy > dominant) {
        dominant = energy;
        partial = h;
      }
    }
    if (partial === 1) return hz;
    const peak = partial * hz;
    // A sustained high, driven string can carry a strong third harmonic
    // while a quieter low string makes the normalized difference ambiguous.
    const driven =
      partial >= 4 &&
      dominant > base * 2.5 &&
      this.power(3 * peak, n) > 0.28 * dominant;
    if (!driven && dominant < base * 44) return hz;
    const offset = (this.rate / n) * 0.42;
    const l = this.power(peak - offset, n);
    const r = this.power(peak + offset, n);
    if (l > dominant || r > dominant) return hz;
    return peak + (0.5 * offset * (l - r)) / (l + r - 2 * dominant);
  }

  private measure(samples: Float32Array) {
    const { stride, maximum, overlap, rate } = this;
    // Leave room for a whole-step bend from fret 24 of a high F string.
    // Searching shorter periods on lower notes invites spurious harmonics.
    const minimum =
      this.note && this.note.midi > 86 ? Math.floor(rate / 1650) : this.minimum;
    const { wave, score, evaluate } = this.correlator;
    // Filter before decimation. Read backwards so the endpoint stays fixed;
    // warm up the filter outside of the compared section.
    let a = 0,
      b = 0,
      c = 0;
    const coefficient = 1 - Math.exp((-2 * Math.PI * 3100) / (rate * stride));
    const length = Math.min(
      Math.floor(samples.length / stride),
      2 * maximum + 40,
    );
    for (let i = length * stride - 1; i >= 0; i--) {
      a += coefficient * (samples[samples.length - 1 - i] - a);
      b += coefficient * (a - b);
      c += coefficient * (b - c);
      if (i % stride === 0) wave[i / stride] = c;
    }

    // McLeod normalized square difference, with at least one full period
    // compared. The window grows with lag instead of making a treble string
    // wait for two complete periods of the lowest string.
    evaluate(minimum - 1, maximum + 1, overlap);
    let maxScore = 0;
    for (let lag = minimum - 1; lag <= maximum + 1; lag++) {
      if (
        lag > minimum &&
        score[lag - 1] > score[lag] &&
        score[lag - 1] >= score[lag - 2]
      ) {
        maxScore = Math.max(maxScore, score[lag - 1]);
      }
    }
    if (maxScore < 0.68) return;
    // Select the earliest credible local maximum to avoid period multiples.
    for (let i = minimum; i <= maximum; i++) {
      const a = score[i - 1],
        b = score[i],
        c = score[i + 1];
      if (b < a || b <= c) continue;
      const offset = (0.5 * (a - c)) / (a + c - 2 * b);
      const lag = i + offset;
      const confidence = b + 0.25 * (c - a) * offset;
      if (confidence < maxScore * 0.954) {
        // With a quieter string ringing underneath a bend, a much longer
        // period can win. Keep a strong local peak following the bend.
        if (!this.note || confidence < maxScore * 0.75) continue;
        const midi = 69 + 12 * Math.log2(rate / lag / 440);
        if (Math.abs(midi - this.note.midi) >= 0.8) continue;
      }
      return {
        midi: 69 + 12 * Math.log2(this.resolve(rate / lag) / 440),
        confidence,
      };
    }
  }

  analyze(samples: Float32Array): Pitch[] {
    // Track amplitude independently from pitch confidence so a soft, periodic
    // note plays quietly and an unpitched pick transient plays nothing.
    let energy = 0;
    for (let i = samples.length - 384; i < samples.length; i++)
      energy += samples[i] * samples[i];
    const rms = Math.sqrt(energy / 384);
    // A soft repick can be quieter than the previous note's sustain. Look for
    // a short damping dip followed by a burst of pick noise on the same string.
    // A second difference emphasizes fast changes over the ringing fundamental.
    let highEnergy = 0;
    for (let i = samples.length - 256; i < samples.length; i++) {
      const delta = samples[i] - 2 * samples[i - 1] + samples[i - 2];
      highEnergy += delta * delta;
    }
    const high = Math.sqrt(highEnergy / 256);
    this.dipAge = rms < this.level * 0.78 ? 0 : this.dipAge + 1;
    const repick = this.dipAge <= 2 && high > Math.max(0.0006, this.treble * 4);
    // A pick on a bright string may barely lift the treble above sustain.
    // Accept a smaller rise only with an amplitude rebound and a break
    // in the periodic waveform, so vibrato and level dips alone don't fire.
    const rebound =
      this.dipAge <= 2 &&
      high > Math.max(0.0006, this.treble * 1.5) &&
      rms > this.level * 1.25;
    const surge = rms > this.level * 2.05;
    this.treble += 0.25 * (high - this.treble);
    // A distinct onset after a rest can be much softer than the last note.
    if (!this.note && rms > 4 * this.level && rms > 0.003) this.peak = rms;
    else this.peak = Math.max(this.peak * 0.988, rms);
    this.sincePick++;
    this.pickAge++;
    this.level += 0.32 * (rms - this.level);
    if (rms < Math.max(0.00085, 0.018 * this.peak)) {
      this.note = undefined;
      this.confirmations = 0;
      this.pickAge = Infinity;
      return [];
    }
    const measured = this.measure(samples);
    if (
      this.note &&
      rms > 0.003 &&
      this.sincePick > 10 &&
      (surge ||
        repick ||
        (rebound &&
          (this.missed > 0 || !measured || measured.confidence < 0.8)))
    )
      this.pickAge = 0;
    const distance =
      measured && this.note
        ? Math.abs(this.note.midi - measured.midi)
        : Infinity;
    if (
      !measured ||
      measured.confidence <
        (distance < 1
          ? 0.68
          : this.note
            ? 0.9
            : measured.midi > 64
              ? 0.81
              : 0.92)
    ) {
      this.confirmations = 0;
      if (this.note && ++this.missed <= 3) return [this.note];
      this.note = undefined;
      return [];
    }
    const { midi, confidence } = measured;
    if (distance > 0.88) {
      this.confirmations =
        Math.abs(this.pending - midi) < 0.55 ? this.confirmations + 1 : 1;
      this.pending = midi;
      const required = this.note
        ? distance > 10
          ? 3
          : 2
        : confidence > (midi < 48 ? 0.982 : 0.955)
          ? 1
          : 2;
      // Brief partials exposed as a string is muted can sound periodic.
      // Demand a stable pitch for five hops only in this quiet tail.
      const quiet = rms < this.peak * 0.2;
      if (this.confirmations < (quiet ? 5 : required)) {
        if (this.note && ++this.missed <= 4) return [this.note];
        this.note = undefined;
        return [];
      }
      this.sincePick = 0;
      this.pickAge = Infinity;
    }
    this.confirmations = 0;
    this.missed = 0;
    const attack =
      this.pickAge <= 5 &&
      this.sincePick > 10 &&
      distance < 0.55 &&
      confidence > 0.9 &&
      this.pickAge >= 1;
    if (attack) {
      this.pickAge = Infinity;
      this.sincePick = 0;
    }
    const velocity = rms / (rms + 0.09);
    this.note = {
      midi:
        this.note && distance < 0.88
          ? this.note.midi * 0.24 + midi * 0.76
          : midi,
      velocity:
        this.note && distance < 0.88 && !attack
          ? this.note.velocity * 0.64 + velocity * 0.36
          : velocity,
    };
    return [attack ? { ...this.note, attack: true } : this.note];
  }
}

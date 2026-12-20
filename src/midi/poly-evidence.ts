import type { Candidate } from "./tracker.ts";

export interface Peak {
  hz: number;
  strength: number;
  remaining: number;
  tolerance: number;
  mask: number;
}

export function harmonicSeries(peaks: Peak[], hz: number, binHz: number) {
  for (const peak of peaks) {
    if (peak.strength < peaks[0].strength * 0.2) break;
    if (
      Math.abs(peak.hz - Math.round(peak.hz / hz) * hz) >
      Math.max(binHz * 1.2, peak.hz * 0.012)
    )
      return false;
  }
  return true;
}

// Refine the first few partial-window estimates in the time domain.
// A pick can favor the 2nd or 3rd harmonic before the FFT resolves its bass.
export function checkPeriod(
  samples: Float32Array,
  hz: number,
  rate: number,
  floor: number,
) {
  const frame = samples.length;
  const span = Math.round(rate * 0.007);
  let early = 0;
  for (let i = 0; i < frame / 4; i += 4) early += samples[i] * samples[i];
  if (early > 1e-5) return hz;
  let best = 0,
    frequency = hz,
    primary = 0;
  for (let multiple = 1; multiple <= 3; multiple++) {
    const center = (rate * multiple) / hz;
    if (hz / multiple < floor * 0.93) break;
    const radius = Math.ceil(center * (multiple === 1 ? 0.045 : 0.08));
    const stride = Math.max(1, Math.floor(center * 0.004));
    for (
      let lag = Math.floor(center) - radius;
      lag <= Math.ceil(center) + radius;
      lag += stride
    ) {
      let norm = 0,
        dot = 0;
      for (let i = frame - 1; i > frame - 1 - span; i -= 3) {
        const x = samples[i],
          y = samples[i - lag];
        norm += x * x + y * y;
        dot += x * y;
      }
      const correlation = (2 * dot) / (norm + 1e-12);
      if (
        correlation > best &&
        (multiple === 1 || correlation > primary + 0.046)
      ) {
        best = correlation;
        frequency = rate / lag;
      }
    }
    if (multiple === 1) primary = best;
  }
  if (best < 0.9) return hz;
  if (frequency < hz * 0.9) {
    // A perfect fifth also repeats at its absent suboctave. Require energy
    // in the proposed lower fundamental over a complete cycle.
    const n = Math.round(rate / frequency);
    let x = 1,
      y = 0,
      re = 0,
      im = 0,
      energy = 0;
    const c = Math.cos((2 * Math.PI) / n),
      s = Math.sin((2 * Math.PI) / n);
    for (let i = frame - n; i < frame; i++) {
      const sample = samples[i];
      re += sample * x;
      im += sample * y;
      energy += sample * sample;
      const next = x * c - y * s;
      y = x * s + y * c;
      x = next;
    }
    if (2 * (re * re + im * im) < 0.004 * energy * n) return hz;
  }
  return frequency;
}

export class OctaveHistory {
  private history: Peak[][] = [];
  private octaves: number[] = [];
  reset() {
    this.history.length = 0;
    this.octaves.length = 0;
  }

  // Greedy subtraction removes every harmonic of an earlier bass note.
  // Allow an octave back only if both its fundamental and second partial
  // rise independently over four hops while the bass stays steady.
  add(pitches: Candidate[], peaks: Peak[], binHz: number, voices: number) {
    const original = pitches.length;
    const prior = this.history.length === 4 ? this.history.shift() : undefined;
    this.history.push(peaks);
    const next: number[] = [];
    if (prior && original >= 2) {
      const amplitude = (frame: Peak[], hz: number) =>
        frame.find(
          (p) => Math.abs(p.hz - hz) < Math.max(binHz * 1.2, hz * 0.013),
        )?.strength ?? 0;
      for (let i = 0; i < original && pitches.length < voices; i++) {
        const fundamental = pitches[i].midi;
        const midi = fundamental + 12;
        if (midi > 81 || pitches.some((p) => Math.abs(p.midi - midi) < 1.2))
          continue;
        const hz = 440 * 2 ** ((fundamental - 69) / 12);
        const bass = amplitude(peaks, hz),
          second = amplitude(peaks, hz * 2),
          fourth = amplitude(peaks, hz * 4);
        if (!bass || !second) continue;
        const was = this.octaves.some((n) => Math.abs(n - midi) < 0.35);
        if (was) {
          if (
            second < bass * 0.65 ||
            second < peaks[0].strength * 0.25 ||
            fourth < second * 0.12
          )
            continue;
        } else {
          if (
            bass < peaks[0].strength * 0.4 ||
            second < bass * 1.15 ||
            fourth < bass * 0.4
          )
            continue;
          const prev = amplitude(prior, hz);
          if (
            prev < bass * 0.88 ||
            prev > bass * 1.16 ||
            amplitude(prior, 2 * hz) > second * 0.64 ||
            amplitude(prior, 4 * hz) > fourth * 0.65
          )
            continue;
        }
        next.push(midi);
        pitches.push({ midi, velocity: Math.min(1, Math.sqrt(5 * second)) });
      }
    }
    this.octaves = next;
    return prior;
  }
}

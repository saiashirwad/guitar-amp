export interface Pitch {
  attack?: boolean;
  /** Fractional MIDI note. 69.5 is 50 cents above A4. */
  midi: number;
  /** Linear 0–1 velocity, with mild compression for quiet strings. */
  velocity: number;
}

interface Peak {
  hz: number;
  strength: number;
  remaining: number;
}

const size = 8192;
const frame = size / 2;
const toMidi = (hz: number) => 69 + 12 * Math.log2(hz / 440);

/** A zero-padded, Hann-windowed transform. Reuse scratch space across frames. */
class Spectrum {
  private real = new Float64Array(size);
  private imag = new Float64Array(size);
  private cos = new Float64Array(frame);
  private sin = new Float64Array(frame);
  private window = new Float64Array(frame);
  private reverse = new Uint16Array(frame);

  constructor() {
    for (let i = 0; i < frame; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / size);
      this.sin[i] = -Math.sin((2 * Math.PI * i) / size);
      this.window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / frame);
      this.reverse[i] = (this.reverse[i >> 1] >> 1) | ((i & 1) * frame);
    }
  }

  transform(samples: Float32Array, bins: number) {
    const { real, imag, reverse, window, cos, sin } = this;
    real.fill(0);
    imag.fill(0);
    for (let i = 0; i < frame; i++) real[reverse[i]] = samples[i] * window[i];
    for (let half = 1; half < size; half *= 2) {
      const step = frame / half;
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

// A pick produces a brief burst of high-frequency energy even if the next
// note is softer. Align this measurement with the centre of the FFT window.
function pickTransient(samples: Float32Array, center: number) {
  let previous = 0,
    current = 0,
    energy = 0;
  for (let i = center - 1024; i < center + 512; i++) {
    const d = samples[i] - 2 * samples[i - 1] + samples[i - 2];
    if (i < center) previous += d * d;
    else {
      current += d * d;
      energy += samples[i] * samples[i];
    }
  }
  if (current <= Math.max(0.0001, previous * 5, energy * 0.0036)) return false;
  // Reject quieter scrapes just before a much louder attack. These
  // later samples already exist in the FFT buffer, so no extra wait.
  let following = 0;
  for (let i = center + 512; i < frame; i++) {
    const d = samples[i] - 2 * samples[i - 1] + samples[i - 2];
    following += d * d;
  }
  return following < current * 12;
}

export class Tracker {
  private steady = 0;
  private fft = new Spectrum();
  private binHz: number;
  private last: Pitch[] = [];
  private held: Array<{ pitch: Pitch; misses: number }> = [];

  constructor(sampleRate: number) {
    this.binHz = sampleRate / size;
  }

  private peaks(samples: Float32Array) {
    const bins = Math.min(frame - 1, Math.floor(5000 / this.binHz));
    const magnitudes = this.fft.transform(samples, bins);
    const peaks: Peak[] = [];
    for (let i = Math.floor(60 / this.binHz); i < bins; i++) {
      const v = magnitudes[i];
      if (v < 0.0005 || v < magnitudes[i - 1] || v <= magnitudes[i + 1])
        continue;
      // The log-magnitude peak is close to parabolic around its maximum.
      const l = Math.log(magnitudes[i - 1] / v);
      const r = Math.log(magnitudes[i + 1] / v);
      const offset = (l - r) / (2 * (l + r));
      const hz = (i + offset) * this.binHz;
      if (hz >= 60) peaks.push({ hz, strength: v, remaining: v });
    }
    peaks.sort((a, b) => b.strength - a.strength);
    // A broad, flat noise floor has no reliable pitch (pick scrape, hiss).
    if (peaks.length >= 40 && peaks[39].strength > peaks[0].strength * 0.37)
      return [];
    return peaks.slice(0, 48);
  }

  analyze(samples: Float32Array): Pitch[] {
    if (samples.length !== frame)
      throw new RangeError("Expected 4096 mono samples");
    const peaks = this.peaks(samples);
    const loudest = peaks[0]?.strength ?? 0;
    if (loudest < 0.002) {
      this.steady = 0;
      this.held = [];
      this.last = [];
      return [];
    }
    const pitches: Pitch[] = [];
    const candidates: number[] = [];
    for (const peak of peaks) {
      if (peak.strength < loudest * 0.06) break;
      for (let harmonic = 1; harmonic <= 3; harmonic++) {
        const hz = peak.hz / harmonic;
        if (
          hz >= 61 &&
          hz <= 1600 &&
          !candidates.some((f) => Math.abs(f - hz) < hz * 0.006)
        )
          candidates.push(hz);
      }
    }
    for (let pass = 0; pass < 6; pass++) {
      let best = 0,
        bestHz = 0,
        strength = 0;
      for (const hz of candidates) {
        let score = 0,
          weight = 0,
          weightedHz = 0,
          first = 0,
          second = 0,
          third = 0,
          fourth = 0,
          maximum = 0;
        for (const peak of peaks) {
          if (peak.remaining < loudest * 0.035) continue;
          const n = Math.round(peak.hz / hz);
          if (n < 1 || n > 10) continue;
          const tolerance = Math.max(1.2 * this.binHz, 0.012 * peak.hz);
          const diff = Math.abs(peak.hz - hz * n);
          if (diff > tolerance) continue;
          const power = peak.remaining * (1 - 0.5 * (diff / tolerance) ** 2);
          if (n === 1) first = power;
          if (n === 2) second = power;
          if (n === 3) third = power;
          if (n === 4) fourth = power;
          maximum = Math.max(maximum, power);
          score += power / Math.sqrt(n);
          // Upper partials resolve close bass notes but can run sharp on stiff strings.
          const w = (power * Math.min(n, 3)) / Math.max(1, n / 3);
          weightedHz += (w * peak.hz) / n;
          weight += w;
        }
        // Two isolated sine waves a fifth apart can mimic partials 2 and 3.
        if (!first && !(second && third && fourth)) continue;
        // Guitar pickups can favor the second or third partial over the fundamental.
        // Reward concordant peaks, never invent a lower octave from an isolated tone.
        if (first) score += Math.min(first, second + third) * 0.8;
        else score += Math.min(second, third, fourth) * 0.85;
        if (hz > 740 && !second && !third) score *= 0.5;
        if (score > best) {
          best = score;
          bestHz = weightedHz / weight;
          strength = maximum;
        }
      }
      if (best < loudest * 0.23 || strength < 0.001) break;
      const midi = toMidi(bestHz);
      const prior = this.last.find((p) => Math.abs(p.midi - midi) < 0.4);
      if (!pitches.some((p) => Math.abs(p.midi - midi) < 0.8)) {
        pitches.push({
          midi: prior ? 0.75 * midi + 0.25 * prior.midi : midi,
          velocity: Math.min(1, Math.sqrt(5 * strength)),
        });
      }
      // Remove explained partials before looking for the next independent string.
      for (const peak of peaks) {
        const n = Math.round(peak.hz / bestHz);
        if (
          n > 0 &&
          Math.abs(peak.hz - n * bestHz) <
            Math.max(this.binHz * 2.5, peak.hz * 0.024)
        )
          peak.remaining = 0;
      }
    }
    // A strong onset speaks immediately. Ask weaker notes to persist through
    // one more frame, and bridge up to two missing frames of a held chord.
    const stable = pitches.filter(
      (p, i) =>
        i === 0 ||
        this.last.some((q) => Math.abs(q.midi - p.midi) < 0.38) ||
        this.held.some((q) => Math.abs(q.pitch.midi - p.midi) < 0.6),
    );
    const current = stable.map((pitch) => ({ pitch, misses: 0 }));
    for (const { pitch, misses } of this.held) {
      if (current.length >= 6) break;
      if (
        misses < 2 &&
        !pitches.some((p) => Math.abs(pitch.midi - p.midi) < 1.2)
      ) {
        current.push({ pitch, misses: misses + 1 });
      }
    }
    // Require one previously held voice and a continuous dominant pitch.
    // A hard repick can briefly add weak sidebands. Allow those, but veto
    // a second comparably strong candidate or an established chord.
    let repick = false;
    if (
      current.length >= 1 &&
      !current.some(
        (n, i) => i > 0 && n.pitch.velocity >= current[0].pitch.velocity * 0.8,
      ) &&
      this.held.length === 1 &&
      !current[0].misses &&
      Math.abs(current[0].pitch.midi - this.held[0].pitch.midi) < 0.35
    ) {
      // Seven hops (~75 ms at 48 kHz) separate attacks. Overlap the
      // transient probes by half a hop to catch picks near a boundary.
      if (
        ++this.steady >= 7 &&
        (pickTransient(samples, frame / 2) ||
          pickTransient(samples, frame / 2 + 256))
      ) {
        repick = true;
        this.steady = 0;
      }
    } else this.steady = 0;
    this.last = pitches;
    this.held = current;
    return current.map((n, i) =>
      repick && i === 0 ? { ...n.pitch, attack: true } : n.pitch,
    );
  }
}

import { resolveHarmonicOverlaps } from "./poly-motion.ts";
import {
  checkPeriod,
  harmonicSeries,
  OctaveHistory,
  type Peak,
} from "./poly-evidence.ts";
import { ChordVerifier } from "./chord-verifier.ts";
import { Spectrum } from "./spectrum.ts";

export interface Pitch {
  attack?: boolean;
  /** Fractional MIDI note. 69.5 is 50 cents above A4. */
  midi: number;
  /** Linear 0–1 velocity, with mild compression for quiet strings. */
  velocity: number;
}

export interface Candidate extends Pitch {
  /** Two or more as-yet unexplained partials support this candidate. */
  supported?: boolean;
  /** Strong evidence of a separate voice in the original spectrum. */
  verified?: boolean;
  /** Independent partials confirm a voice coincident with a bass harmonic. */
  overlapping?: boolean;
  /** A likely partial must not initiate a new MIDI voice. */
  uncertain?: boolean;
  /** Carried across a brief gap without a fresh measurement. */
  bridged?: boolean;
}

const size = 8192;
const frame = size / 2;
const toMidi = (hz: number) => 69 + 12 * Math.log2(hz / 440);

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
  readonly window: number;
  private readonly bass?: { fft: Spectrum; samples: Float32Array };
  private readonly voices: number;
  private readonly floor: number;
  private steady = 0;
  private readonly verifier?: ChordVerifier;

  private readonly octaves = new OctaveHistory();
  private start = 0;
  private fft = new Spectrum();
  private binHz: number;
  private last: Candidate[] = [];
  private held: Array<{ pitch: Candidate; misses: number; age: number }> = [];

  constructor(sampleRate: number, strings = 6, floorHz?: number) {
    this.binHz = sampleRate / size;
    // Ten partials through A5 require a spectrum extending to 8.8 kHz.
    if (sampleRate >= 32000) this.verifier = new ChordVerifier(this.binHz);
    this.voices = Math.max(6, Math.min(8, Math.round(strings) || 6));
    this.floor =
      floorHz && floorHz > 0 ? Math.max(36, Math.min(61, floorHz * 0.97)) : 61;
    // Below C2, adjacent low strings can merge in the fast FFT.
    // Preserve older samples for a second estimate once notes sustain.
    this.window = floorHz && floorHz > 0 && floorHz < 65 ? frame * 2 : frame;
    if (this.window > frame) {
      this.bass = {
        fft: new Spectrum(frame),
        samples: new Float32Array(frame / 2),
      };
    }
  }

  private peaks(magnitudes: Float64Array, full: Float32Array) {
    const bins = Math.min(frame - 1, Math.floor(5000 / this.binHz));
    const peaks: Peak[] = [];
    const low = Math.min(60, this.floor);
    const gather = (
      mags: Float64Array,
      width: number,
      min: number,
      max: number,
    ) => {
      for (let i = Math.floor(min / width); i < Math.ceil(max / width); i++) {
        const v = mags[i];
        if (v < 0.0005 || v < mags[i - 1] || v <= mags[i + 1]) continue;
        // Log magnitudes are approximately parabolic near a peak.
        const l = Math.log(Math.max(1e-15, mags[i - 1] / v)),
          r = Math.log(Math.max(1e-15, mags[i + 1] / v));
        const hz = (i + (l - r) / (2 * (l + r))) * width;
        if (hz < min || hz >= max) continue;
        const bass = width < this.binHz;
        // The long-window estimate should never sustain a muted bass.
        const strength = bass
          ? Math.min(v, 2 * magnitudes[Math.round(hz / this.binHz)])
          : v;
        if (strength < 0.0005) continue;
        peaks.push({
          hz,
          strength,
          remaining: strength,
          tolerance: Math.max(width * (bass ? 0.84 : 1.2), 0.012 * hz),
          mask: Math.max(
            Math.min(width * (bass ? 2 : 2.5), hz * 0.1),
            hz * 0.024,
          ),
        });
      }
    };
    const split = this.bass && this.start >= 16 ? 230 : low;
    if (this.bass && split > low) {
      // Double the aperture and decimate by four. The extra transform
      // covers the bass only. The initial attack uses the fast FFT.
      const { samples: lowSamples, fft } = this.bass;
      for (let i = 0; i < lowSamples.length; i++) {
        const index = i * 4;
        lowSamples[i] =
          (full[index] + full[index + 1] + full[index + 2] + full[index + 3]) *
          0.25;
      }
      const width = this.binHz / 2;
      const mags = fft.transform(lowSamples, Math.ceil(split / width) + 1);
      gather(mags, width, low, split);
    }
    gather(magnitudes, this.binHz, split, bins * this.binHz);
    peaks.sort((a, b) => b.strength - a.strength);
    // A broad, flat noise floor has no reliable pitch (pick scrape, hiss).
    if (peaks.length >= 40 && peaks[39].strength > peaks[0].strength * 0.37)
      return [];
    return peaks.slice(0, 48);
  }

  analyze(full: Float32Array): Candidate[] {
    if (full.length !== this.window)
      throw new RangeError("Expected " + this.window + " mono samples");
    const samples = full.length === frame ? full : full.subarray(-frame);
    const magnitudes = this.fft.transform(
      samples,
      Math.min(
        frame - 1,
        Math.ceil((this.verifier ? 9000 : 5000) / this.binHz),
      ),
    );
    const peaks = this.peaks(magnitudes, full);
    const loudest = peaks[0]?.strength ?? 0;
    // The FFT can still contain a loud chord for several hops after
    // a mute. Check the newest 8 ms before accepting its fading partials.
    let tailEnergy = 0;
    for (let i = frame - 384; i < frame; i++)
      tailEnergy += samples[i] * samples[i];
    if (
      loudest < 0.002 ||
      tailEnergy < 384 * Math.max(0.0007, 0.025 * loudest) ** 2
    ) {
      this.steady = 0;
      this.start = 0;
      this.octaves.reset();
      this.held = [];
      this.last = [];
      return [];
    }
    this.start++;
    const pitches: Candidate[] = [];
    const candidates: number[] = [];
    for (const peak of peaks) {
      if (peak.strength < loudest * 0.06) break;
      for (let harmonic = 1; harmonic <= 3; harmonic++) {
        const hz = peak.hz / harmonic;
        if (
          hz >= this.floor &&
          hz <= 1600 &&
          !candidates.some((f) => Math.abs(f - hz) < hz * 0.006)
        )
          candidates.push(hz);
      }
    }
    for (let pass = 0; pass < this.voices; pass++) {
      let best = 0,
        bestHz = 0,
        strength = 0,
        supported = false;
      for (const hz of candidates) {
        let score = 0,
          weight = 0,
          weightedHz = 0,
          first = 0,
          second = 0,
          third = 0,
          fourth = 0,
          fifth = 0,
          seventh = 0,
          maximum = 0;
        for (const peak of peaks) {
          if (peak.remaining < loudest * 0.035) continue;
          const n = Math.round(peak.hz / hz);
          if (n < 1 || n > 10) continue;
          const tolerance = peak.tolerance;
          const diff = Math.abs(peak.hz - hz * n);
          if (diff > tolerance) continue;
          const power = peak.remaining * (1 - 0.5 * (diff / tolerance) ** 2);
          if (n === 1) first = power;
          if (n === 2) second = power;
          if (n === 3) third = power;
          if (n === 4) fourth = power;
          if (n === 5) fifth = power;
          if (n === 7) seventh = power;
          maximum = Math.max(maximum, power);
          score += power / Math.sqrt(n);
          // Upper partials resolve close bass notes but can run sharp on stiff strings.
          const w = (power * Math.min(n, 3)) / Math.max(1, n / 3);
          weightedHz += (w * peak.hz) / n;
          weight += w;
        }
        // Two isolated sine waves a fifth apart can mimic partials 2 and 3.
        // The fundamental of an established string can fade before its
        // partials. Do not split them into two fresh notes on the decay.
        const fading =
          !first &&
          second &&
          third &&
          (fourth || fifth || seventh) &&
          this.held.some(
            (n) => n.age >= 10 && Math.abs(n.pitch.midi - toMidi(hz)) < 0.35,
          );
        if (!first && !fading && !(second && third && fourth)) continue;
        // In a chord a fifth can also produce the fourth partial. Without
        // an independent odd partial, prefer two directly observed voices.
        if (
          !first &&
          !fading &&
          (hz < 61 || (!seventh && !harmonicSeries(peaks, hz, this.binHz)))
        )
          continue;
        // Guitar pickups can favor the second or third partial over the fundamental.
        // Reward concordant peaks, never invent a lower octave from an isolated tone.
        if (first) score += Math.min(first, second + third) * 0.8;
        else score += Math.min(second, third, fourth) * 0.85;
        // A bright pickup can make a string's second or third partial win
        // the search and then leave its fundamental as a separate voice.
        // Taper that advantage only while a lower peak is still unexplained.
        if (
          hz > 440 &&
          peaks.some(
            (p) =>
              p.remaining > loudest * 0.1 &&
              (Math.abs(p.hz - hz / 2) < p.tolerance ||
                Math.abs(p.hz - hz / 3) < p.tolerance),
          )
        )
          score *= Math.max(0.55, 440 / hz);
        if (hz > 740 && !second && !third) score *= 0.5;
        // Favor a stable fundamental when one of its own partials swells.
        if (
          first &&
          second &&
          third &&
          harmonicSeries(peaks, hz, this.binHz) &&
          this.held.some(
            (p) => p.age >= 2 && Math.abs(p.pitch.midi - toMidi(hz)) < 0.5,
          )
        )
          score *= 1.18;
        if (fading) score *= 1.4;
        if (score > best) {
          best = score;
          bestHz = weightedHz / weight;
          strength = maximum;
          supported =
            (first > loudest * 0.1 &&
              Math.max(second, third, fifth, seventh) > loudest * 0.055) ||
            (!first && Math.min(second, third, fourth) > loudest * 0.055);
        }
      }
      if (best < loudest * 0.23 || strength < 0.001) break;
      if (!pass && this.start <= 6) {
        const refined = checkPeriod(
          samples,
          bestHz,
          this.binHz * size,
          this.floor,
        );
        if (refined >= this.floor) bestHz = refined;
      }
      // During a strum a partial can pull the weighted estimate across
      // a semitone. Prefer a strong fundamental that still matches the
      // previous frame rather than interrupting that voice.
      if (
        this.held.length &&
        bestHz < 200 &&
        (this.start <= 8 || this.held.length <= 3)
      ) {
        const estimate = toMidi(bestHz);
        const anchor = this.held.find(
          (n) => Math.abs(n.pitch.midi - estimate) < 0.95,
        );
        if (anchor && Math.abs(anchor.pitch.midi - estimate) > 0.4) {
          const peak = peaks.find(
            (n) =>
              n.strength >= 0.55 * loudest &&
              Math.abs(toMidi(n.hz) - anchor.pitch.midi) < 0.2,
          );
          if (peak) bestHz = peak.hz;
        }
      }
      const midi = toMidi(bestHz);
      const prior = this.last.find((p) => Math.abs(p.midi - midi) < 0.4);
      if (!pitches.some((p) => Math.abs(p.midi - midi) < 0.8)) {
        pitches.push({
          midi: prior ? 0.75 * midi + 0.25 * prior.midi : midi,
          velocity: Math.min(1, Math.sqrt(5 * strength)),
          supported,
        });
      }
      // Remove explained partials before looking for the next independent string.
      for (const peak of peaks) {
        const n = Math.round(peak.hz / bestHz);
        if (n > 0 && Math.abs(peak.hz - n * bestHz) < peak.mask)
          peak.remaining = 0;
      }
    }
    const priorPeaks = this.octaves.add(
      pitches,
      peaks,
      this.binHz,
      this.voices,
    );
    this.verifier?.check(
      pitches,
      peaks,
      magnitudes,
      this.held,
      this.start,
      this.voices,
    );
    // Wait for the initial strum to settle before looking for separate
    // attacks hidden in the harmonics of already ringing notes.
    if (this.start >= 15 && priorPeaks)
      resolveHarmonicOverlaps(
        pitches,
        peaks,
        this.held,
        this.voices,
        priorPeaks,
      );
    // A strong onset speaks immediately. Ask weaker notes to persist through
    // one more frame, and bridge up to two missing frames of a held chord.
    const stable = pitches.filter(
      (p, i) =>
        i === 0 ||
        p.overlapping ||
        this.last.some((q) => Math.abs(q.midi - p.midi) < 0.38) ||
        this.held.some((q) => Math.abs(q.pitch.midi - p.midi) < 0.6),
    );
    const current = stable.map((pitch) => {
      const prior = this.held.find(
        (n) => Math.abs(n.pitch.midi - pitch.midi) < 0.6,
      );
      return { pitch, misses: 0, age: (prior?.age ?? 0) + 1 };
    });
    for (const { pitch, misses, age } of this.held) {
      if (current.length >= this.voices) break;
      // Bridging a transient sideband before the first FFT fills lets
      // an unconfirmed pitch survive long enough to trigger a MIDI note.
      if (
        (age >= 3 || this.start >= 9) &&
        misses < 2 &&
        !pitches.some((p) => Math.abs(pitch.midi - p.midi) < 1.2)
      ) {
        current.push({ pitch, misses: misses + 1, age });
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
    return current.map((n, i) => {
      if (n.misses) return { ...n.pitch, bridged: true };
      return repick && i === 0 ? { ...n.pitch, attack: true } : n.pitch;
    });
  }
}

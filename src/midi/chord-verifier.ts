import model from "./voice-model.json" with { type: "json" };
import type { Candidate } from "./tracker.ts";
import type { Peak } from "./poly-evidence.ts";

// The network scores a single measured peak in its harmonic context.
// Its inputs mirror train_voices.py. Use the existing FFT and precompute
// the bin lookups so every audio hop reuses the same scratch buffers.
const first = 38,
  last = 81;
const partials = 20;
const normalize = 1 / Math.log(101);

export class ChordVerifier {
  private input = new Float64Array(model.ratios.length + partials + 1);
  private stages = model.layers.map(
    (layer) => new Float64Array(layer.bias.length),
  );
  private grid: { bins: number[]; offsets: number[] }[] = [];

  constructor(binHz: number) {
    for (let key = first; key <= last; key++) {
      const center = (440 * 2 ** ((key - 69) / 12)) / binHz;
      const bins = model.ratios.map((r) => Math.round(center * r));
      const offsets = bins
        .slice(0, partials)
        .map((bin, i) => (bin - center * model.ratios[i]) * 0.65);
      this.grid.push({ bins, offsets });
    }
  }

  // Return a logit. Only strong evidence can start a quiet new voice.
  // A held voice needs less evidence to survive a brief spectral dip.
  private score(magnitudes: Float64Array, scale: number, key: number) {
    const { bins, offsets } = this.grid[key - first];
    let x = this.input;
    const floor = 0.002 * scale;
    for (let i = 0; i < bins.length; i++) {
      const j = bins[i];
      x[i] = Math.log1p((100 * magnitudes[j]) / scale) * normalize;
      if (i < partials) {
        const slope = Math.log(
          (magnitudes[j + 1] + floor) / (magnitudes[j - 1] + floor),
        );
        x[bins.length + i] =
          x[i] * (Math.min(1.5, Math.max(-1.5, slope)) + offsets[i]);
      }
    }
    x[x.length - 1] = (key - 60) / 36;
    for (let k = 0; k < model.layers.length; k++) {
      const layer = model.layers[k],
        stage = this.stages[k];
      for (let i = 0; i < layer.bias.length; i++) {
        let sum = layer.bias[i];
        const w = layer.weights[i];
        for (let j = 0; j < w.length; j++) sum += x[j] * w[j];
        stage[i] = stage.length === 1 ? sum : Math.max(0, sum);
      }
      x = stage;
    }
    return x[0];
  }

  check(
    pitches: Candidate[],
    peaks: Peak[],
    magnitudes: Float64Array,
    held: ReadonlyArray<{ pitch: Candidate; age: number }>,
    hop: number,
    voices: number,
  ) {
    if (pitches.length < 2) return;
    const level = peaks[0].strength;
    for (const p of pitches) {
      const key = Math.round(p.midi);
      if (key < first || key > last) continue;
      const upper = 440 * 2 ** ((p.midi - 69) / 12);
      const harmonic = peaks.some(
        (n) =>
          n.strength > level * 0.13 &&
          (Math.abs(n.hz - upper / 2) < Math.min(upper * 0.015, n.tolerance) ||
            Math.abs(n.hz - upper / 3) < Math.min(upper * 0.009, n.tolerance)),
      );
      if (hop < 5) {
        p.uncertain = harmonic;
        continue;
      }
      const score = this.score(magnitudes, level, key);
      p.uncertain = score < (harmonic ? 1 : -2.5);
      const stable = held.some(
        (n) =>
          n.age >= 3 &&
          Math.abs(n.pitch.midi - p.midi) < 0.6 &&
          n.pitch.verified,
      );
      p.verified = score > (stable ? -1.5 : 2.5) && hop >= 6;
    }
    if (hop < 6) return;
    // A likely overtone can occupy the last slot and block a real string.
    // Keep the dominant voice and pitches already present for two hops.
    if (pitches.length >= 4) {
      for (let i = pitches.length - 1; i > 0; i--) {
        const p = pitches[i];
        if (
          p.uncertain &&
          !held.some((n) => n.age >= 2 && Math.abs(n.pitch.midi - p.midi) < 0.6)
        )
          pitches.splice(i, 1);
      }
    }

    // Greedy subtraction can remove a second string at an octave or a
    // fifth. Reconsider measured peaks only near changes in the chord.
    const fresh = hop <= 16 || held.some((n) => n.age < 9 && !n.pitch.verified);
    for (
      let i = 0;
      i < Math.min(peaks.length, 20) && pitches.length < voices;
      i++
    ) {
      const peak = peaks[i];
      if (peak.strength < level * 0.085) break;
      const midi = 69 + 12 * Math.log2(peak.hz / 440);
      const key = Math.round(midi);
      if (
        key < first ||
        key > last ||
        Math.abs(key - midi) > 0.42 ||
        pitches.some((p) => Math.abs(p.midi - midi) < 1.15)
      )
        continue;
      const sustained = held.some((n) => Math.abs(n.pitch.midi - midi) < 0.6);
      if (!sustained && !fresh) continue;
      const score = this.score(magnitudes, level, key);
      if (score < (sustained ? -1.5 : 3)) continue;
      pitches.push({
        midi,
        velocity: Math.min(1, Math.sqrt(5 * peak.strength)),
        supported: true,
        verified: true,
      });
    }
    // A soft fundamental can merge with its neighbor in a dense chord.
    // Propose it from the second harmonic only when the third, energy
    // near the root, and a stricter model score agree.
    if (pitches.length < 3 || pitches.length >= voices) return;
    for (
      let i = 0;
      i < Math.min(18, peaks.length) && pitches.length < voices;
      i++
    ) {
      const second = peaks[i];
      if (second.strength < level * 0.1) break;
      const hz = second.hz / 2;
      const midi = 69 + 12 * Math.log2(hz / 440);
      const key = Math.round(midi);
      if (
        key < 40 ||
        key > 80 ||
        Math.abs(midi - key) > 0.4 ||
        pitches.some((p) => Math.abs(p.midi - midi) < 1.15)
      )
        continue;
      if (magnitudes[this.grid[key - first].bins[1]] < level * 0.055) continue;
      const third = peaks.find(
        (n) => Math.abs(n.hz - 3 * hz) < Math.max(4, hz * 0.028),
      );
      if (!third || third.strength < level * 0.05) continue;
      const sustained = held.some((n) => Math.abs(n.pitch.midi - midi) < 0.6);
      if (!sustained && !fresh) continue;
      if (this.score(magnitudes, level, key) < (sustained ? 1 : 4.5)) continue;
      pitches.push({
        midi,
        velocity: Math.min(1, Math.sqrt(5 * second.strength)),
        supported: true,
        verified: true,
      });
    }
  }
}

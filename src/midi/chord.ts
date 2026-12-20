import model from "./chord-model.json" with { type: "json" };
import { Spectrum } from "./spectrum.ts";
import { hz } from "./notes.ts";

// A shared harmonic classifier. See scripts/transcription/train_chord.py.
// Only called by the transcription worker, never during audio rendering.
function likelihood(input: number[]) {
  for (const { bias, weights } of model.layers) {
    input = weights.map((row, i) => {
      let sum = bias[i];
      for (let j = 0; j < row.length; j++) sum += row[j] * input[j];
      return bias.length === 1 ? sum : Math.max(0, sum);
    });
  }
  return 1 / (1 + Math.exp(-input[0]));
}
export class ChordModel {
  readonly frame: number;
  private fft: Spectrum;
  private bins: number;
  private grid: { midi: number; partials: number[][] }[] = [];
  constructor(rate: number, low: number, high: number) {
    this.frame = Math.round(rate * 0.128);
    const size = 2 ** Math.ceil(Math.log2(this.frame * 2));
    this.bins = size / 2;
    this.fft = new Spectrum(size, this.frame, true);
    for (let midi = Math.max(28, low); midi <= Math.min(93, high); midi++) {
      const partials = model.ratios.map((r) =>
        [-26, -13, 0, 13, 26].map((c) =>
          Math.round((hz(midi + c / 100) * r * size) / rate),
        ),
      );
      this.grid.push({ midi, partials });
    }
  }
  predict(samples: Float32Array) {
    if (samples.length !== this.frame) throw Error("Wrong chord window");
    const mag = this.fft.transform(samples, this.bins);
    let peak = 0;
    for (let i = 1; i <= this.bins; i++) peak = Math.max(peak, mag[i]);
    const result: { midi: number; score: number }[] = [];
    if (peak < 0.001) return result;
    for (const { midi, partials } of this.grid) {
      const features = partials.map((indices) => {
        let amp = 0;
        for (const i of indices)
          if (i <= this.bins) amp = Math.max(amp, mag[i]);
        return Math.log1p((100 * amp) / peak) / Math.log(101);
      });
      // Only evaluate pitches with evidence of a fundamental.
      if (features[8] < 0.21) continue;
      features.push((midi - 60) / 36);
      const score = likelihood(features);
      if (score > 0.2) result.push({ midi, score });
    }
    return result.sort((a, b) => b.score - a.score);
  }
}

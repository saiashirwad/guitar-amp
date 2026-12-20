import { hz } from "../../src/midi/notes.ts";
import { searchStretch, Stretch } from "../../src/midi/stretch.ts";
import { stats, type Row } from "./pitch.ts";

const rate = 48000;
// Include E4 in five positions with different amounts of partial stretch.
// These are numerical parity fixtures, not ground truth for string ID.
const notes = [36, 38, 40, 45, 50, 55, 59, 64, 64, 64, 64, 64, 76, 83];
function pluck(length: number, midi: number, i: number) {
  const fundamental = hz(midi + (((i * 23) % 75) - 37) / 100);
  const stiffness = 0.000025 * 1.34 ** (i % 12);
  const signal = new Float32Array(length);
  for (let h = 1; h <= 20; h++) {
    const f =
      fundamental * h * Math.sqrt((1 + stiffness * h * h) / (1 + stiffness));
    if (f >= rate / 2) break;
    const amplitude = Math.sin(h * 0.45) / h;
    for (let j = 0; j < length; j++) {
      const t = j / rate;
      signal[j] += amplitude * Math.sin(2 * Math.PI * f * t) * Math.exp(-h * t);
    }
  }
  return signal;
}

type Fit = ReturnType<typeof searchStretch> & { gpuScore?: number };

export async function stretchBench(
  device: GPUDevice | null,
  report: (r: Row) => void,
  warn: (message: string) => void,
) {
  const fft = new Stretch(rate);
  const examples = notes.map((midi, i) => {
    const samples = pluck(fft.frame, midi, i);
    const spectrum = fft.spectrum(samples)!.slice();
    return {
      samples,
      midi,
      spectrum,
      reference: searchStretch(spectrum, fft.binHz, midi),
    };
  });

  const rounds = 3;
  const summary = {
    rate,
    samples: fft.frame,
    notes,
    measuredPerRow: examples.length * rounds,
    validated: false,
  };
  async function measure(
    method: string,
    run: (...args: Parameters<typeof searchStretch>) => Fit | Promise<Fit>,
  ) {
    const validatedRows: Row[] = [];
    for (const includeSpectrum of [false, true]) {
      const task = includeSpectrum
        ? "String · spectrum + grid"
        : "String · grid";
      const times: number[] = [];
      let error = 0;
      // One warm-up sweep also checks every candidate before ranking a method.
      for (let round = -1; round < rounds; round++) {
        for (const { samples, midi, spectrum, reference } of examples) {
          const start = performance.now();
          const input = includeSpectrum ? fft.spectrum(samples)! : spectrum;
          const result = run(input, fft.binHz, midi);
          const fit = result instanceof Promise ? await result : result;
          if (round >= 0) times.push(performance.now() - start);
          error = Math.max(
            error,
            Math.abs(fit.score - reference.score),
            Math.abs((fit.gpuScore ?? fit.score) - reference.score),
          );
          if (
            !(error <= 1e-4) ||
            fit.stiffness !== reference.stiffness ||
            fit.cents !== reference.cents
          ) {
            throw Error(
              `${method} failed grid parity at MIDI ${midi} (score error ${error}, stiffness ${fit.stiffness} vs ${reference.stiffness}, cents ${fit.cents} vs ${reference.cents})`,
            );
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      validatedRows.push({ task, method, ...stats(times), error });
    }
    validatedRows.forEach(report);
  }

  await measure("JavaScript", searchStretch);
  if (device) {
    try {
      const { gpuStretch } = await import("../../src/midi/gpu-stretch.ts");
      const grid = await gpuStretch(device, examples[0].spectrum.length);
      try {
        await measure("TypeGPU", grid.run);
        summary.validated = true;
      } finally {
        grid.close();
      }
    } catch (error) {
      warn(`TypeGPU unavailable · ${error}`);
    }
  }
  return summary;
}

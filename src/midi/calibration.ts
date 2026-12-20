import { detectorTuning } from "./setup.ts";
import { Listener } from "./listener.ts";
import { gain, learnGain, type Guitar } from "./touch.ts";

export const stages = [
  { end: 2, prompt: "Mute the strings." },
  { end: 5, prompt: "Pick a few soft notes, one at a time." },
  { end: 8, prompt: "Pick hard, one string at a time." },
];
export const duration = stages.at(-1)!.end;

function percentile(values: number[], q: number) {
  values.sort((a, b) => a - b);
  return values[Math.floor(q * (values.length - 1))] ?? 0;
}

// Use the same tracker, stride and pre-curve velocity as live solo mode.
// Ignore isolated pitch estimates and percussive, unpitched attacks.
function measure(
  samples: Float32Array,
  rate: number,
  scale: number,
  setup?: Guitar["setup"],
) {
  const tracker = new Listener(rate, "solo", undefined, detectorTuning(setup));
  const levels: number[] = [];
  const notes = new Map<number, number>();
  let previous = NaN;
  let run = 0;
  for (let i = 0; i < samples.length; i += 128) {
    const pitches = tracker.push(samples.subarray(i, i + 128), scale);
    if (!pitches) continue;
    const p = pitches[0];
    if (!p) {
      previous = NaN;
      continue;
    }
    run = Math.abs(p.midi - previous) < 0.5 ? run + 1 : 1;
    previous = p.midi;
    if (run < 5) continue;
    levels.push(p.velocity);
    const key = Math.round(p.midi);
    notes.set(key, (notes.get(key) ?? 0) + 1);
  }
  return { levels, notes };
}

export function calibrate(
  samples: Float32Array,
  rate: number,
  setup?: Guitar["setup"],
) {
  if (samples.length !== duration * rate)
    throw Error("Incomplete calibration.");
  const peaks: number[] = [];
  const step = Math.round(rate * 0.02);
  for (let i = 0; i < samples.length; i += step) {
    let peak = 0;
    for (let j = i; j < Math.min(i + step, samples.length); j++)
      peak = Math.max(peak, Math.abs(samples[j]));
    peaks.push(peak);
  }
  const gainDb = learnGain(peaks);
  const scale = gain({ gainDb });
  // Leave space to react to the cue before measuring each passage.
  const phase = (index: number) =>
    measure(
      samples.subarray(
        ((stages[index - 1]?.end ?? 0) + 0.25) * rate,
        stages[index].end * rate,
      ),
      rate,
      scale,
      setup,
    );
  const quiet = phase(0);
  const soft = phase(1);
  const hard = phase(2);
  if (soft.levels.length < 40 || hard.levels.length < 40)
    throw Error("Too few clear notes. Play single notes and let each ring.");
  const noise = percentile(quiet.levels, 0.98);
  const light = percentile(soft.levels, 0.8);
  const strong = percentile(hard.levels, 0.9);
  const floor = 1.35 * noise + 0.012;
  if (floor > 0.35 || floor > light * 0.65)
    throw Error(
      "Too much background signal. Mute the strings for the first step.",
    );
  if (strong < 1.15 * light)
    throw Error("Play more softly in step two and harder in step three.");
  // Invert the existing exponential touch curve to map soft notes near 30%.
  const sensitivity = Math.min(
    85,
    Math.max(
      25,
      Math.round(50 - 45 * Math.log2(Math.log(0.3) / Math.log(light))),
    ),
  );
  const pitches = [
    ...new Set(
      [soft, hard].flatMap(({ notes }) =>
        [...notes].filter(([, count]) => count >= 8).map(([key]) => key),
      ),
    ),
  ].sort((a, b) => a - b);
  if (!pitches.length) throw Error("Hold each note longer and try again.");
  return {
    gainDb,
    sensitivity,
    threshold: Math.ceil(floor / 0.0035),
    calibration: { pitches, noise, light, strong },
  } satisfies Omit<Guitar, "name">;
}

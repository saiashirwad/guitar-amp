// Standalone detector audit. Optional argument is the private data directory
// produced by prepare.py, techs.py, chords.py and triads.py.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Listener, type ListenMode } from "../../src/midi/listener.ts";
import { hz } from "../../src/midi/notes.ts";
import { compileCorrelator } from "../../src/midi/correlator.ts";

const kernel = await compileCorrelator();
const profiles = [
  [1],
  [1, 0.5, 0.25, 0.12, 0.1],
  [0.3, 1, 0.3, 0.4],
  [0.2, 0.5, 1, 0.3],
  [0.2, 1, 0.1],
  [0.1, 0.4, 0.3, 0.4, 0.5, 0.2, 0.1],
];

function sweep(rate: number, mode: ListenMode, lowest: number) {
  let firstCorrect = 0,
    lastCorrect = 0,
    trials = 0,
    maxFirstMs = 0;
  for (const harmonics of profiles)
    for (const offset of [0, 64, 128, 192])
      for (const detune of [0, -0.25]) {
        const listener = new Listener(rate, mode, kernel, {
          floorHz: hz(lowest),
          strings: 8,
        });
        const key = lowest + detune;
        const pcm = Float32Array.from(
          { length: Math.ceil(0.16 * rate) },
          (_, i) => {
            const t = (i - offset) / rate;
            if (t < 0) return 0;
            return (
              0.15 *
              (1 - Math.exp(-1800 * t)) *
              harmonics.reduce(
                (sum, w, j) =>
                  sum +
                  w * Math.sin(t * hz(key) * (j + 1) * 2 * Math.PI + 0.23 * j),
                0,
              )
            );
          },
        );
        let sounded = false,
          last = false;
        for (let i = 0; i + 128 <= pcm.length; i += 128) {
          const notes = listener.push(pcm.subarray(i, i + 128), 1);
          if (!notes) continue;
          last = notes.length === 1 && Math.abs(notes[0].midi - key) < 0.5;
          if (!sounded && notes.length) {
            sounded = true;
            if (last) firstCorrect++;
            maxFirstMs = Math.max(
              maxFirstMs,
              ((i + 128 - offset) * 1000) / rate,
            );
          }
        }
        if (last) lastCorrect++;
        trials++;
      }
  return {
    rate,
    mode,
    lowest,
    firstCorrect,
    lastCorrect,
    trials,
    maxFirstMs: +maxFirstMs.toFixed(2),
  };
}

type Clip = {
  path: string;
  onset: number;
  midi?: number;
  target?: number[];
  checkpoints?: number[];
};
function recordings(base: string, folder: string) {
  const dir = join(base, folder);
  const clips: Clip[] = JSON.parse(
    readFileSync(join(dir, "manifest.json"), "utf8"),
  );
  return (clips[0].checkpoints ?? [80, 240]).map((ms) => {
    let exact = 0,
      hits = 0,
      extra = 0,
      missing = 0,
      anyWrongPitch = 0;
    for (const clip of clips) {
      const pcm = new Float32Array(
        Uint8Array.from(readFileSync(join(dir, clip.path))).buffer,
      );
      const expected = new Set(clip.target ?? [clip.midi!]);
      const listener = new Listener(48000, "poly", kernel);
      let notes: number[] = [],
        wrong = false;
      for (let i = 0; i + 128 <= clip.onset + ms * 48; i += 128) {
        const pitches = listener.push(pcm.subarray(i, i + 128), 1);
        if (!pitches) continue;
        notes = [...new Set(pitches.map((p) => Math.round(p.midi)))];
        if (notes.some((n) => !expected.has(n))) wrong = true;
      }
      const correct = notes.filter((n) => expected.has(n)).length;
      hits += correct;
      extra += notes.length - correct;
      missing += expected.size - correct;
      if (notes.length === correct && expected.size === correct) exact++;
      if (wrong) anyWrongPitch++;
    }
    return {
      folder,
      ms,
      count: clips.length,
      exact,
      hits,
      extra,
      missing,
      // Chord examples may contain a previous strum. Count transient errors
      // only on isolates, where a single reference applies to the entire clip.
      ...(clips[0].midi !== undefined ? { anyWrongPitch } : {}),
    };
  });
}
const rows = [];
for (const rate of [44100, 48000])
  for (const mode of ["solo", "poly"] as const)
    for (const lowest of [28, 30, 33, 35, 36, 38, 40])
      rows.push(sweep(rate, mode, lowest));
const base = process.argv[2];
console.log(
  JSON.stringify(
    {
      simd: !!kernel,
      rows,
      recordings: base
        ? [".", "techs", "chords", "triads"].flatMap((group) =>
            recordings(base, group),
          )
        : undefined,
    },
    null,
    2,
  ),
);

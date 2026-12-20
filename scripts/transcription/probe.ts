// Run from repository root with Node 26 and FFmpeg. No device or session data.
// Synthetic detector-only tests. No claims of string ID or end-to-end latency.
import { execFileSync } from "node:child_process";
import { Listener, type ListenMode } from "../../src/midi/listener.ts";
import { Tracker } from "../../src/midi/tracker.ts";
import { Focus } from "../../src/midi/focus.ts";
import { hz } from "../../src/midi/notes.ts";
import { compileCorrelator } from "../../src/midi/correlator.ts";
import { fixtures, type Fixture, rate } from "../lab/fixtures.ts";
import { analyze, truth, type Trace } from "../lab/analysis.ts";
import { score } from "../lab/metrics.ts";

const profiles = [
  [1],
  [1, 0.5, 0.25, 0.12, 0.1],
  [0.3, 1, 0.3, 0.4],
  [0.2, 0.5, 1, 0.3],
  [0.2, 1, 0.1],
  [0.1, 0.4, 0.3, 0.4, 0.5, 0.2, 0.1],
];
const offsets = [0, 64, 128, 192];
const kernel = await compileCorrelator();
const median = (xs: number[]) => {
  if (!xs.length) return null;
  xs.sort((a, b) => a - b);
  return (
    (xs[Math.floor((xs.length - 1) / 2)] + xs[Math.floor(xs.length / 2)]) / 2
  );
};

// Same partial weights and offsets as tests/solo.test.ts, evaluated on both trackers.
function isolated(sr: number, mode: ListenMode, key: number) {
  const windows: number[] = [];
  let correctFirst = 0,
    wrongFirst = 0,
    silent = 0,
    correctFinal = 0;
  for (const harmonics of profiles)
    for (const offset of offsets) {
      const tracker = new Listener(sr, mode, kernel);
      const audio = Float32Array.from(
        { length: Math.ceil(0.16 * sr) },
        (_, i) => {
          const t = (i - offset) / sr;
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
      let first: number | undefined,
        last: number | undefined,
        firstCorrect: number | undefined;
      for (let i = 0; i + 128 <= audio.length; i += 128) {
        const p = tracker.push(audio.subarray(i, i + 128), 1);
        if (!p) continue;
        last = p[0]?.midi;
        if (last === undefined) continue;
        first ??= last;
        if (Math.abs(last - key) < 0.5)
          firstCorrect ??= ((i + 128 - offset) * 1000) / sr;
      }
      if (first === undefined) silent++;
      else if (Math.abs(first - key) < 0.5) correctFirst++;
      else wrongFirst++;
      if (last !== undefined && Math.abs(last - key) < 0.5) correctFinal++;
      if (firstCorrect !== undefined) windows.push(firstCorrect);
    }
  return {
    sr,
    mode,
    key,
    hz: hz(key),
    trials: offsets.length * profiles.length,
    correctFirst,
    wrongFirst,
    silent,
    correctFinal,
    anyCorrect: windows.length,
    medianFirstCorrectMs: median(windows),
  };
}

function strum(name: string, keys: number[]): Fixture {
  // One possible timbre, 18 ms per string. All open strings, low to high.
  const plucks = keys.map((key, i) => ({
    key,
    strength: 0.09,
    start: 0.15 + 0.018 * i,
    duration: 1.32,
  }));
  const audio = new Float32Array(Math.round(1.78 * rate));
  for (const { key, start, strength, duration } of plucks)
    for (let j = 0; j < duration * rate; j++) {
      const t = j / rate;
      audio[Math.round(rate * start) + j] +=
        strength *
        Math.min(1, t / 0.0015, (duration - t) / 0.012) *
        Math.exp(-1.5 * t) *
        profiles[1].reduce(
          (sum, w, i) =>
            sum + w * Math.sin(2 * Math.PI * hz(key) * (i + 1) * t + 0.23 * i),
          0,
        );
    }
  return { name, description: "Synthetic open strum", plucks, audio };
}

function measure(f: Fixture) {
  const raw: Trace = { hop: 512, frames: [[]] },
    focused: Trace = { hop: 512, frames: [[]] };
  const tracker = new Tracker(rate),
    focus = new Focus();
  const padded = new Float32Array(f.audio.length + 4096);
  padded.set(f.audio, 4096);
  for (let end = 512; end < f.audio.length; end += 512) {
    const p = tracker.analyze(padded.subarray(end, end + 4096));
    raw.frames.push(p);
    focused.frames.push(focus.select(p, false));
  }
  const ref = truth(f)!;
  // Floating-point seconds in lab truth can double-mark grid-aligned attacks.
  // In these fixtures each synthetic pluck has its own unique onset sample.
  const seen = new Set<number>();
  for (const frame of ref.frames)
    for (const n of frame) {
      if (!n.attack || n.onsetSample === undefined) continue;
      if (seen.has(n.onsetSample)) delete n.attack;
      else seen.add(n.onsetSample);
    }
  if (seen.size !== f.plucks!.length)
    throw Error("Unexpected number of onset samples in " + f.name);
  const live = analyze(f, false);
  if (
    focused.frames.some(
      (frame, i) =>
        frame.length !== live.frames[i].length ||
        frame.some(
          (n, j) => Math.abs(n.midi - live.frames[i][j].midi) > 0.0001,
        ),
    )
  )
    throw Error("Focus path differs from Listener");
  return {
    name: f.name,
    expected: f.plucks!.map((p) => p.key),
    beforeFocus: score(raw, ref, rate),
    live: score(live, ref, rate),
  };
}

const isolatedRuns = [];
for (const sr of [44100, 48000])
  for (const mode of ["solo", "poly"] as const)
    for (const key of [30, 33, 34.75, 35, 35.25, 36, 38, 40])
      isolatedRuns.push(isolated(sr, mode, key));
const open = [
  strum("Standard", [40, 45, 50, 55, 59, 64]),
  strum("Drop D", [38, 45, 50, 55, 59, 64]),
  strum("DADGAD", [38, 45, 50, 55, 57, 62]),
  strum("Drop C", [36, 43, 48, 53, 57, 62]),
  strum("B standard", [35, 40, 45, 50, 54, 59]),
];
console.log(
  JSON.stringify(
    {
      revision: execFileSync("git", ["rev-parse", "HEAD"], {
        encoding: "utf8",
      }).trim(),
      node: process.version,
      simd: !!kernel,
      notes:
        "Synthetic signals only. Isolated signals sustain 160 ms, leading pitch within 50 cents. Chords use the existing lab frame score at 48 kHz. Before Focus additionally includes pitches which never reach MIDI.",
      isolated: isolatedRuns,
      chords: [...fixtures().filter((f) => f.plucks), ...open].map(measure),
    },
    null,
    2,
  ),
);

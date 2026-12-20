// node scripts/transcription/expression-check.ts > .check/expression-study/run.json
// Optional positional case names select a subset. --sweep varies key and sample rate.
// firstMs is detector latency from each pick. Other timestamps
// use the 4096-sample FFT midpoint relative to the moving pick. Events are
// [ms, fractional MIDI]. Error stats use matches only, within25Pct includes
// misses. Listener attack flags denote repicks. Each string is picked once.
import { Listener } from "../../src/midi/listener.ts";
import { Notes } from "../../src/midi/notes.ts";
import { detectorTuning, fourths } from "../../src/midi/setup.ts";
import type { Pitch } from "../../src/midi/tracker.ts";

// Separate difficulty check with faster downward slides, different
// balances, pitch offsets, phases, pick timing and transpositions.
const challenge = process.argv.includes("--challenge");
const hop = 512,
  center = 2048;
const round = (x: number) => Math.round(x * 100) / 100;
const ramp = (t: number, start: number, length: number) =>
  Math.max(0, Math.min(1, (t - start) / length));
const motions = {
  bend: (t: number) =>
    challenge
      ? 1.65 * (ramp(t, 118, 156) - ramp(t, 476, 126))
      : 2 * (ramp(t, 160, 210) - ramp(t, 570, 210)),
  vibrato: (t: number) =>
    0.38 *
    Math.sin((2 * Math.PI * (challenge ? 6.7 : 5.5) * (t - 160)) / 1000) *
    ramp(t, 160, 40) *
    (1 - ramp(t, 780, 40)),
  slide: (t: number) =>
    challenge ? -5 * ramp(t, 156, 188) : 5 * ramp(t, 180, 270),
};
type Case = [string, keyof typeof motions, number, number[], boolean?];
const cases: Case[] = [
  ["bend", "bend", 67, []],
  ["vibrato", "vibrato", 64, []],
  ["slide", "slide", 59, []],
  ["bend-pedal", "bend", 67, [50]],
  ["vibrato-chord", "vibrato", 64, [45, 55]],
  ["slide-chord", "slide", 59, [40, 50]],
  ["bend-octave", "bend", 62, [50]],
  ["bend-overtone", "bend", 50, [], true],
  ["slide-overtone", "slide", 55, [45], true],
];

function run(
  [name, motion, key, held, strong]: Case,
  rate: number,
  transpose: number,
) {
  const ms = rate / 1000;
  // Times relative to the moving pick. Pedals ring before and after it.
  if (challenge && motion === "slide") key += 5;
  const voices = [key, ...held]
    .map((k) => k + transpose)
    .map((base, i) => ({
      base,
      start: i ? -240 + (challenge ? 48 : 35) * i : 0,
      end: i ? 1150 : 960,
      pitch: (t: number) =>
        base +
        (challenge ? [0.08, -0.09, 0.04][i] : 0) +
        (i ? 0 : motions[motion](t)),
      errors: [] as number[],
      frames: 0,
      first: null as number | null,
      gaps: [] as { startMs: number; frames: number }[],
      missing: 0,
      active: false,
      returns: 0,
    }));
  const lead = 360;
  const audio = new Float32Array(hop * Math.ceil(((lead + 1450) * ms) / hop));
  // Integrate instantaneous frequency so the glide is phase continuous.
  for (const [i, v] of voices.entries()) {
    const weights =
      !i && strong
        ? [0.19, 1, 0.46, 0.32, 0.21, 0.12]
        : [1, 0.62, 0.39, 0.24, 0.14, 0.08];
    let phase = challenge ? 0.41 + i * 0.28 : 0;
    for (
      let n = Math.round((lead + v.start) * ms);
      n < (lead + v.end) * ms;
      n++
    ) {
      const t = n / ms - lead,
        age = t - v.start;
      phase += (2 * Math.PI * 440 * 2 ** ((v.pitch(t) - 69) / 12)) / rate;
      let sample = 0;
      for (const [j, w] of weights.entries())
        sample +=
          w *
          Math.sin((j + 1) * phase + 0.37 * j + 0.8 * i) *
          Math.exp((-age * (1 + j * 0.55)) / 2100);
      audio[n] +=
        (i ? 0.09 : challenge ? 0.083 : 0.115) *
        sample *
        (1 - Math.exp(-age / 1.5)) *
        ramp(v.end - t, 0, 10);
    }
  }
  const listener = new Listener(
    rate,
    "poly",
    undefined,
    detectorTuning(fourths()),
  );
  const attacks: number[][] = [],
    extras: number[][] = [];
  // Count actual MIDI note-ons separately. A clean pitch trajectory may
  // still retrigger when the wheel runs out of range.
  const active = new Map<number, number>();
  const on: number[] = [];
  const notes = new Notes(([op, k]) => {
    const channel = op & 15;
    if ((op & 240) === 144) {
      if (active.has(channel)) throw Error("Channel collision");
      active.set(channel, k);
      on.push(k);
    } else if ((op & 240) === 128) {
      if (active.get(channel) !== k) throw Error("Unmatched note off");
      active.delete(channel);
    }
  });
  let previous: Pitch[] = [];
  let extraStarts = 0;
  for (let n = 128; n <= audio.length; n += 128) {
    const raw = listener.push(audio.subarray(n - 128, n), 1);
    if (raw) notes.update(raw, "bend", 0, 12);
    // Listener suppresses repeated empty frames. Still score every hop.
    if (n % hop) continue;
    const t = (n - center) / ms - lead;
    const remaining = (raw ?? []).filter((p) => p.velocity > 0);
    // These trajectories stay > 2 semitones apart. Disjoint +/-100 cent
    // gates allow nearest matching without reusing any detection.
    for (const v of voices) {
      const age = t - v.start;
      if (age < -center / ms || t > v.end + 90) continue;
      const target = v.pitch(t);
      remaining.sort(
        (a, b) => Math.abs(a.midi - target) - Math.abs(b.midi - target),
      );
      const p =
        remaining[0] && Math.abs(remaining[0].midi - target) <= 1
          ? remaining.shift()
          : undefined;
      if (p) {
        if (p.attack) attacks.push([round(t), round(p.midi)]);
        v.first ??= round(age + center / ms);
      }
      // Ignore confirmation and mute edges for sustain statistics only.
      if (age < 80 || t + center / ms >= v.end - 10) continue;
      v.frames++;
      if (p) {
        if (!v.active && v.errors.length) v.returns++;
        v.active = true;
        v.errors.push(Math.abs(p.midi - target) * 100);
      } else {
        v.missing++;
        if (v.active || !v.gaps.length)
          v.gaps.push({ startMs: round(t), frames: 0 });
        v.active = false;
        v.gaps[v.gaps.length - 1].frames++;
      }
    }
    for (const p of remaining) {
      extras.push([round(t), round(p.midi)]);
      if (p.attack) attacks.push([round(t), round(p.midi)]);
      const index = previous.findIndex((q) => Math.abs(p.midi - q.midi) < 0.8);
      if (index < 0) extraStarts++;
      else previous.splice(index, 1);
    }
    previous = remaining;
  }
  const scores = voices.map((v) => {
    const e = v.errors.sort((a, b) => a - b);
    return {
      key: v.base,
      firstMs: v.first,
      frames: v.frames,
      missing: v.missing,
      gaps: v.gaps.map(({ startMs, frames }) => ({
        startMs,
        durationMs: round((frames * hop) / ms),
      })),
      returns: v.returns,
      maeCents: e.length
        ? round(e.reduce((a, b) => a + b, 0) / e.length)
        : null,
      p95Cents: e.length ? round(e[Math.ceil(0.95 * e.length) - 1]) : null,
      within25Pct: round((100 * e.filter((x) => x <= 25).length) / v.frames),
    };
  });
  return {
    name,
    rate,
    transpose,
    midi: { expected: voices.map((v) => v.base), on, stuck: active.size },
    moving: scores[0],
    held: scores.slice(1),
    extraStarts,
    extraPitchFrames: extras.length,
    unwantedAttacks: attacks.length,
    attacks,
    extras,
  };
}
const args = process.argv.slice(2);
const sweep = challenge || args.includes("--sweep");
const names = args.filter((x) => x !== "--sweep" && x !== "--challenge");
for (const name of names)
  if (!cases.some((c) => c[0] === name)) throw Error("Unknown case " + name);
const results = [];
for (const rate of sweep ? [48000, 44100] : [48000]) {
  for (const transpose of challenge
    ? [2, 4, 6, 8, 10, 11]
    : sweep
      ? [0, 1, 3, 5, 7, 9]
      : [0]) {
    for (const c of cases)
      if (!names.length || names.includes(c[0]))
        results.push(run(c, rate, transpose));
  }
}
const totals = results.reduce(
  (sum, r) => {
    const exact =
      r.midi.on
        .slice()
        .sort((a, b) => a - b)
        .join() ===
      r.midi.expected
        .slice()
        .sort((a, b) => a - b)
        .join();
    sum.exactAttacks += Number(exact);
    sum.extraPitchFrames += r.extraPitchFrames;
    sum.stuck += r.midi.stuck;
    sum.missing += r.moving.missing;
    sum.frames += r.moving.frames;
    for (const held of r.held) sum.missingHeld += held.missing;
    return sum;
  },
  {
    cases: results.length,
    exactAttacks: 0,
    extraPitchFrames: 0,
    stuck: 0,
    missing: 0,
    frames: 0,
    missingHeld: 0,
  },
);
console.log(
  JSON.stringify(
    { challenge, hop, alignmentSamples: center, totals, results },
    null,
    2,
  ),
);

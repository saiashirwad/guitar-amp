import { execFileSync, spawnSync } from "node:child_process";
import test from "node:test";
import assert from "node:assert/strict";
import { Tracker } from "../src/midi/tracker.ts";

function strings(rate: number, notes: number[], weights: number[]) {
  const out = new Float32Array(4096);
  for (const midi of notes) {
    const step = (2 * Math.PI * 440 * 2 ** ((midi - 69) / 12)) / rate;
    weights.forEach((gain, j) => {
      for (let i = 0; i < out.length; i++)
        out[i] += gain * Math.sin(step * i * (j + 1));
    });
  }
  return out;
}

for (const rate of [44100, 48000]) {
  test(
    "A muted chord does not keep playing from the earlier FFT window at " +
      rate,
    () => {
      const tracker = new Tracker(rate);
      const samples = strings(rate, [57, 60, 65], [0.1, 0.05, 0.03]);
      assert.ok(tracker.analyze(samples).length);
      samples.fill(0.00015, -512);
      assert.deepEqual(tracker.analyze(samples), []);
      assert.deepEqual(tracker.analyze(samples), []);
      const soft = strings(rate, [55, 60, 65], [0.01, 0.005, 0.003]);
      assert.ok(tracker.analyze(soft).length);
    },
  );
  test("Strong second partials do not double a dyad at " + rate, () => {
    for (const notes of [
      [61, 64],
      [71, 75],
    ]) {
      const tracker = new Tracker(rate);
      const samples = strings(rate, notes, [0.02, 0.1, 0.01, 0.04]);
      tracker.analyze(samples);
      const keys = tracker.analyze(samples).map((p) => Math.round(p.midi));
      assert.deepEqual(
        keys.sort((a, b) => a - b),
        notes,
      );
    }
  });
  test(
    "Separate chord tones without triggering their overtones at " + rate,
    () => {
      const tracker = new Tracker(rate);
      for (const notes of [
        [48, 52, 55],
        [50, 54, 57],
        [55, 60, 64, 69],
      ]) {
        const samples = strings(rate, notes, [0.1, 0.053, 0.033, 0.025, 0.014]);
        tracker.analyze(samples);
        const pitches = tracker.analyze(samples);
        assert.deepEqual(
          pitches.map((p) => Math.round(p.midi)).sort((a, b) => a - b),
          notes,
        );
        assert.ok(pitches.every((p) => p.velocity > 0 && p.velocity <= 1));
        assert.deepEqual(tracker.analyze(new Float32Array(4096)), []);
      }
    },
  );
  test("Track slow bends to within five cents at " + rate, () => {
    const tracker = new Tracker(rate);
    for (let i = 0; i < 24; i++) {
      const midi = 59.3 + i * 0.1;
      const notes = tracker.analyze(strings(rate, [midi], [0.09, 0.06, 0.03]));
      assert.equal(notes.length, 1);
      assert.ok(Math.abs(notes[0].midi - midi) < 0.05);
    }
  });
}
test("Reject broadband noise and recover a missing fundamental", () => {
  const tracker = new Tracker(48000);
  let seed = 42;
  const noise = Float32Array.from({ length: 4096 }, () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return 0.3 * (seed / 2 ** 32 - 0.5);
  });
  assert.deepEqual(tracker.analyze(noise), []);
  const notes = tracker.analyze(strings(48000, [45], [0, 0.08, 0.075, 0.06]));
  assert.equal(notes.length, 1);
  assert.ok(Math.abs(notes[0].midi - 45) < 0.1);
});

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
// See docs/riffs.md for reference notes. These are spot checks, not a
// frame-by-frame annotation of each performance.
function riff(name: string) {
  const raw = execFileSync(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-i",
      "public/riffs/" + name + ".mp3",
      "-ac",
      "1",
      "-ar",
      "48000",
      "-f",
      "f32le",
      "-",
    ],
    { maxBuffer: 4_000_000 },
  );
  const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
  const tracker = new Tracker(48000);
  const frames = [];
  for (let i = 0; i + 4096 <= samples.length; i += 960) {
    const pitches = tracker.analyze(samples.subarray(i, i + 4096));
    assert.ok(pitches.length <= 6);
    assert.ok(
      pitches.every(
        (p) => Number.isFinite(p.midi) && p.velocity > 0 && p.velocity <= 1,
      ),
    );
    frames.push(pitches.map((p) => p.midi));
  }
  assert.ok(
    frames.some((notes) => notes.length > 0),
    name,
  );
  return frames;
}

test("Real guitar checks at 20ms hops", { skip: !hasFfmpeg }, () => {
  const a = riff("a-major")[10];
  assert.deepEqual(
    a.map(Math.round).sort((a, b) => a - b),
    [45, 52, 57, 61, 64],
  );
  const g = riff("g-chord")[10].map(Math.round);
  assert.ok([43, 50, 55].every((n) => g.includes(n)));
  const bend = riff("bend");
  for (const [frame, midi] of [
    [12, 73.1],
    [40, 75.8],
    [56, 73.2],
  ])
    assert.ok(Math.abs(bend[frame][0] - midi) < 0.25);
  const low = riff("low-riff");
  assert.ok(Math.abs(low[40][0] - 40) < 0.25);
  const blues = riff("blues");
  assert.ok(Math.abs(blues[65][0] - 79) < 0.35);
  for (const name of ["strat", "solo", "jazz"]) riff(name);
});

test("A bare perfect fifth does not become a phantom suboctave", () => {
  const tracker = new Tracker(48000);
  const s = strings(48000, [48, 55], [0.1]);
  tracker.analyze(s);
  assert.deepEqual(
    tracker
      .analyze(s)
      .map((p) => Math.round(p.midi))
      .sort((a, b) => a - b),
    [48, 55],
  );
});

import { Focus } from "../src/midi/focus.ts";
test(
  "Played notes on real guitar suppress extra voices while retaining chords",
  { skip: !hasFfmpeg },
  () => {
    for (const clip of ["bend", "blues", "solo", "a-major", "g-chord"]) {
      const solo = new Focus(),
        poly = new Focus();
      const raw = execFileSync(
        "ffmpeg",
        [
          "-loglevel",
          "error",
          "-i",
          "public/riffs/" + clip + ".mp3",
          "-ar",
          "48000",
          "-f",
          "f32le",
          "-",
        ],
        { maxBuffer: 4_000_000 },
      );
      const samples = new Float32Array(
        raw.buffer,
        raw.byteOffset,
        raw.byteLength / 4,
      );
      const tracker = new Tracker(48000);
      let multiple = 0,
        kept = 0,
        soloFrames = 0,
        total = 0;
      for (let i = 0; i + 4096 <= samples.length; i += 960) {
        const notes = tracker.analyze(samples.subarray(i, i + 4096));
        const lead = solo.select(notes, true);
        assert.ok(lead.length <= 1);
        soloFrames += lead.length;
        if (notes.length > 1) multiple++;
        if (poly.select(notes, false).length > 1) kept++;
        total++;
      }
      assert.ok(soloFrames > total * 0.7);
      if (clip.endsWith("major") || clip.endsWith("chord"))
        assert.ok(kept > total * 0.8);
      else assert.ok(kept < multiple * 0.4);
    }
  },
);

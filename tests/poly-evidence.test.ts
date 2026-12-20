import test from "node:test";
import assert from "node:assert/strict";
import { Listener, type ListenMode } from "../src/midi/listener.ts";
import { Focus } from "../src/midi/focus.ts";
import { hz } from "../src/midi/notes.ts";
import { compileCorrelator } from "../src/midi/correlator.ts";

const kernel = await compileCorrelator();

function render(
  rate: number,
  mode: ListenMode,
  floor: number,
  note: number,
  weights: number[],
) {
  const stream = new Listener(rate, mode, kernel, {
    strings: 8,
    floorHz: hz(floor),
  });
  const pcm = Float32Array.from({ length: Math.ceil(rate * 0.44) }, (_, i) => {
    const t = i / rate;
    return t >= 0.28
      ? 0
      : 0.15 *
          (1 - Math.exp(-1800 * t)) *
          weights.reduce(
            (v, w, j) =>
              v + w * Math.sin(2 * Math.PI * t * hz(note) * (j + 1) + 0.23 * j),
            0,
          );
  });
  const frames = [];
  for (let i = 0; i + 128 <= pcm.length; i += 128) {
    const pitches = stream.push(pcm.subarray(i, i + 128), 1);
    if (pitches) frames.push({ ms: (1000 * (i + 128)) / rate, pitches });
  }
  return frames;
}

for (const rate of [44100, 48000, 96000]) {
  test("Deep tuning tracks through ring wrap and releases at " + rate, () => {
    for (const mode of ["solo", "poly"] as const) {
      for (const floor of [30, 33, 35]) {
        const note = floor - 0.25;
        const trace = render(rate, mode, floor, note, [0.2, 0.5, 1, 0.3]);
        const first = trace[0];
        assert.ok(
          first && first.ms <= (mode === "solo" ? 55 : 85),
          mode + " onset",
        );
        assert.ok(Math.abs(first.pitches[0].midi - note) < 0.5);
        const held = trace.filter((x) => x.ms > 190 && x.ms <= 270);
        assert.ok(held.length > 3);
        assert.ok(
          held.every(
            (x) =>
              x.pitches.length === 1 &&
              Math.abs(x.pitches[0].midi - note) < 0.1,
          ),
        );
        assert.deepEqual(trace.at(-1)?.pitches, []);
      }
    }
  });
}

test("Quiet candidates need independent partials and a sustained chord", () => {
  const chord = [
    { midi: 55, velocity: 0.8 },
    { midi: 59, velocity: 0.7 },
  ];
  const focus = new Focus();
  const quiet = { midi: 62, velocity: 0.4 };
  for (let i = 0; i < 8; i++)
    assert.ok(!focus.select([...chord, quiet], false).includes(quiet));
  const supported = { ...quiet, supported: true };
  for (let i = 0; i < 4; i++)
    assert.ok(!focus.select([...chord, supported], false).includes(supported));
  assert.ok(focus.select([...chord, supported], false).includes(supported));
  focus.reset();
  for (let i = 0; i < 8; i++)
    assert.ok(!focus.select([chord[0], supported], false).includes(supported));
});

test("A bare fifth cannot create a note one octave below its root at onset", () => {
  const tracker = new Listener(48000, "poly");
  const audio = Float32Array.from(
    { length: 9600 },
    (_, i) =>
      0.1 *
      (Math.sin((2 * Math.PI * hz(55) * i) / 48000) +
        Math.sin((2 * Math.PI * hz(62) * i) / 48000)),
  );
  let last: number[] = [];
  for (let i = 0; i + 128 <= audio.length; i += 128) {
    const notes = tracker.push(audio.subarray(i, i + 128), 1);
    if (!notes) continue;
    last = notes.map((p) => Math.round(p.midi)).sort();
    assert.ok(!last.includes(43));
  }
  assert.deepEqual(last, [55, 62]);
});

import test from "node:test";
import assert from "node:assert/strict";
import { Focus } from "../src/midi/focus.ts";
import { Tracker } from "../src/midi/tracker.ts";
import { hz } from "../src/midi/notes.ts";

test("A gap in spectral evidence can sustain a chord voice but cannot finish its onset", () => {
  const rate = 48000;
  const tone = (midi: number, i: number) =>
    Math.sin((2 * Math.PI * hz(midi) * i) / rate);
  const lead = Float32Array.from({ length: 4096 }, (_, i) => 0.1 * tone(55, i));
  const pair = lead.map((x, i) => x + 0.08 * tone(59, i));
  const tracker = new Tracker(rate);
  const focus = new Focus();
  const keys = (samples: Float32Array) =>
    focus
      .select(tracker.analyze(samples), false)
      .map((p) => Math.round(p.midi));

  for (let i = 0; i < 10; i++) keys(lead);
  // One frame for tracker stability, then only two of three confirmations.
  for (let i = 0; i < 3; i++) assert.deepEqual(keys(pair), [55]);
  assert.deepEqual(keys(lead), [55]);
  assert.deepEqual(keys(lead), [55]);
  for (let i = 0; i < 4; i++) keys(pair);
  assert.deepEqual(keys(lead), [55, 59]);
  assert.deepEqual(keys(lead), [55, 59]);
  assert.deepEqual(keys(lead), [55]);
});

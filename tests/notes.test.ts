import { test } from "node:test";
import assert from "node:assert/strict";
import { Notes, hz } from "../src/midi/notes.ts";
const note = (midi: number) => ({ midi, velocity: 0.5 });
test("snap transposes independently and stops all six channels", () => {
  const sent: number[][] = [];
  const notes = new Notes((bytes) => sent.push(bytes));
  const input = [40.2, 45, 50, 55, 59.3, 64.1].map(note);
  assert.deepEqual(
    notes.update(input, "snap", -12).map((p) => p.midi),
    [28, 33, 38, 43, 47, 52],
  );
  notes.update(input.reverse(), "snap", -12);
  notes.stop();
  assert.deepEqual(
    sent.filter((e) => e[0] >> 4 === 9).map((e) => e[0]),
    [144, 145, 146, 147, 148, 149],
  );
  assert.equal(sent.filter((e) => e[0] >> 4 === 8).length, 6);
});
test("bend recenters an attack while exact preserves its offset", () => {
  const sent: number[][] = [];
  const notes = new Notes((bytes) => sent.push(bytes));
  const play = (n: number) =>
    notes.update([note(n), note(64)], "bend", 0)[0].midi;
  assert.equal(play(69.28), 69);
  play(69.88);
  assert.equal(play(70.28), 70);
  assert.equal(sent.filter((e) => e[0] === 144).length, 1);
  assert.deepEqual(sent.at(-1), [224, 0, 96]);
  notes.stop();
  assert.equal(notes.update([note(69.28)], "exact", 0)[0].midi, 69.28);
  assert.equal(hz(69), 440);
});

import { Focus } from "../src/midi/focus.ts";
test("Solo ignores isolated jumps and never stacks partials", () => {
  const focus = new Focus();
  const played = [57, 57, 57, 69, 57, 57, 62, 62, 62].map((midi) =>
    focus.select([note(midi), note(76)], true).map((n) => n.midi),
  );
  assert.deepEqual(played, [
    [],
    [57],
    [57],
    [57],
    [57],
    [57],
    [57],
    [62],
    [62],
  ]);
  assert.deepEqual(focus.select([], true), []);
});
test("Poly keeps an independent strong chord tone and rejects a weak octave and transient", () => {
  const focus = new Focus();
  for (let i = 0; i < 6; i++) {
    const notes = focus.select(
      [
        note(48),
        { midi: 60, velocity: 0.38 },
        note(55),
        ...(i === 4 ? [note(66)] : []),
      ],
      false,
    );
    if (i >= 2)
      assert.deepEqual(
        notes.map((n) => n.midi),
        [48, 55],
      );
  }
});

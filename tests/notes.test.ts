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

test("Poly lets ambiguous strum peaks settle and follows a held slide", () => {
  const focus = new Focus();
  const play = (midi: number) =>
    focus.select([note(midi), note(48)], false).map((n) => n.midi);
  assert.deepEqual(play(60.55), []);
  assert.deepEqual(play(60.51), []);
  assert.deepEqual(play(60.2), [60.2, 48]);
  for (const midi of [60.6, 61.1, 61.5, 62, 62.4])
    assert.deepEqual(play(midi), [midi, 48]);

  focus.reset();
  for (let i = 0; i < 4; i++) assert.ok(!play(75).includes(75));
  assert.deepEqual(play(75), [75, 48]);
});

test("One MIDI channel carries a long slide while the pedal tone remains stationary", () => {
  for (const range of [2, 12, 24, 48]) {
    const sent: number[][] = [];
    const notes = new Notes((bytes) => sent.push(bytes));
    const distance = Math.min(range, 7);
    for (let i = 0; i <= distance * 5; i++) {
      const pair = [note(59.15 + i / 5), note(50)];
      const result = notes.update(
        i % 2 ? pair.reverse() : pair,
        "bend",
        0,
        range,
      );
      assert.ok(
        Math.abs(Math.max(...result.map((p) => p.midi)) - (59 + i / 5)) < 1e-5,
      );
    }
    const attacks = sent.filter(([op]) => (op & 240) === 144);
    assert.deepEqual(
      attacks.map(([op, key]) => [op, key]),
      [
        [144, 59],
        [145, 50],
      ],
    );
    assert.equal(sent.filter(([op]) => op === 225).length, 1);
    const [, lo, hi] = sent.filter(([op]) => op === 224).at(-1)!;
    const semitones = (((hi << 7) + lo - 8192) * range) / 8192;
    assert.ok(Math.abs(semitones - distance) < 0.004);
    notes.stop();
    assert.deepEqual(sent.filter(([op]) => op === 224).at(-1), [224, 0, 64]);
    assert.equal(sent.filter(([op]) => (op & 240) === 128).length, 2);
  }
});

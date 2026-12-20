import { test } from "node:test";
import assert from "node:assert/strict";
import { LiveFrets, type Fit } from "../src/midi/live-frets.ts";
import { PickFit } from "../src/midi/pick-fit.ts";
import { Listener } from "../src/midi/listener.ts";
import { detectorTuning, standard, tunings } from "../src/midi/setup.ts";
import { hz } from "../src/midi/notes.ts";

const rate = 48000;
const pitch = (midi: number, attack = false) => ({
  midi,
  velocity: 0.6,
  attack,
});
const learned = {
  ...standard(),
  stiffness: [0.0007, 0.0004, 0.0003, 0.00017, 0.00007, 0.000021],
};
const fit = (id: number, frame: number): Fit => ({
  id,
  frame,
  stiffness: learned.stiffness[4] * 2 ** (5 / 6),
});

test("An isolated fit can place E4 on B5 but cannot resurrect a release or change a new pick", () => {
  const board = new LiveFrets(learned, rate, true);
  const a = board.update([pitch(64)], 1024)!;
  assert.equal(board.current.notes.length, 1);
  assert.ok(board.refine(fit(a.id, 2048)));
  assert.deepEqual(board.current.notes[0].position?.best, {
    string: 2,
    fret: 5,
  });
  const b = board.update([pitch(64, true)], 5000)!;
  assert.notEqual(a.id, b.id);
  assert.equal(board.refine(fit(a.id, 5100)), false);
  assert.equal(board.current.notes[0].position?.confident, false);
  board.update([], 5300);
  assert.equal(board.refine(fit(b.id, 5400)), false);
  assert.deepEqual(board.current.notes, []);
});

test("A stale, overlapping or bent pick is ineligible for a string correction", () => {
  for (const change of [[pitch(64)], [pitch(64), pitch(59)], [pitch(64.6)]]) {
    const board = new LiveFrets(learned, rate);
    const pick = board.update([pitch(64)], 100)!;
    board.update(change, 5000);
    if (change.length === 2) board.update([pitch(64)], 5200);
    assert.equal(
      board.refine(
        fit(
          pick.id,
          change.length === 1 && change[0].midi === 64 ? 1800 : 5200,
        ),
      ),
      false,
    );
  }
});

test("Changing chord rank, bending and lifting fingers keep each active anchor", () => {
  const board = new LiveFrets(standard(), rate);
  board.update([pitch(45), pitch(57), pitch(61), pitch(64)], 1024);
  const held = board.current.notes[2];
  const anchor = held.position!.best;
  for (let i = 1; i <= 5; i++) {
    board.update([pitch(61 + 0.4 * i), pitch(45), pitch(57)], 1024 + i * 512);
    assert.equal(board.current.notes[0].id, held.id);
    assert.deepEqual(board.current.notes[0].position?.best, anchor);
  }
  board.update([pitch(63)], 4800);
  assert.equal(board.current.notes.length, 1);
  assert.equal(board.current.notes[0].key, 61);
  assert.equal(board.current.notes[0].midi, 63);
  assert.deepEqual(board.current.notes[0].position?.best, anchor);
  board.update([], 5312);
  assert.equal(board.current.notes.length, 0);
});

test("In a close cluster the closest pair wins, independent of input order", () => {
  const board = new LiveFrets(standard(), rate);
  board.update([pitch(60), pitch(61)], 512);
  const ids = board.current.notes.map((n) => n.id);
  board.update([pitch(60.56), pitch(61.08)], 1024);
  assert.deepEqual(
    board.current.notes.map((n) => n.id),
    ids,
  );
});

test("A chord can never acquire extra voices from the position estimator", () => {
  const board = new LiveFrets(standard(), rate);
  for (let i = 1; i <= 90; i++) {
    assert.equal(board.update([pitch(55), pitch(59)], 512 * i), undefined);
    assert.deepEqual(
      board.current.notes.map((n) => n.key),
      [55, 59],
    );
    assert.ok(board.current.notes.every((n) => !n.inferred));
    assert.equal(
      new Set(board.current.notes.map((n) => n.position?.best.string)).size,
      2,
    );
  }
});

function pluck(key: number) {
  const pcm = new Float32Array(8192);
  for (let h = 1; h <= 16; h++) {
    const step =
      (2 * Math.PI * hz(key) * h * Math.sqrt(1 + 0.00008 * h * h)) / rate;
    for (let i = 1024; i < pcm.length; i++)
      pcm[i] += (0.18 * Math.sin(step * (i - 1024))) / h;
  }
  return pcm;
}
test("Fit uses the original attack whichever port gets there first", () => {
  const samples = pluck(64);
  function run(when: number) {
    const worker = new PickFit(rate, false);
    let result: Fit | undefined;
    for (let frame = 512; frame <= samples.length; frame += 512) {
      if (frame === when)
        result =
          worker.push({ key: 64, id: 7, connected: false, frame: 2048 }) ??
          result;
      result =
        worker.push({ frame, audio: samples.subarray(frame - 512, frame) }) ??
        result;
    }
    assert.equal(result?.id, 7);
    return result?.stiffness;
  }
  assert.equal(run(1024), run(6144));
});
test("A low D is rejected in standard and accepted when the string is tuned down", () => {
  const samples = pluck(38);
  for (const down of [true, false]) {
    const setup = standard();
    if (down) setup.open = [...tunings["Drop D"]];
    const listener = new Listener(
      rate,
      "solo",
      undefined,
      detectorTuning(setup),
    );
    const seen = new Set<number>();
    for (let i = 0; i < samples.length; i += 128)
      for (const p of listener.push(samples.subarray(i, i + 128), 1) ?? [])
        seen.add(Math.round(p.midi));
    assert.equal(seen.has(38), down);
  }
});

test("Only display waits for an ambiguous Solo pick, with a deadline for missing fits", () => {
  const board = new LiveFrets(learned, rate, true);
  const a = board.update([pitch(64)], 1024)!;
  assert.equal(board.current.notes.length, 1);
  assert.equal(board.display.notes.length, 0);
  board.update([pitch(64)], 2048);
  assert.ok(board.refine(fit(a.id, 2048)));
  assert.deepEqual(board.display.notes[0].position?.best, {
    string: 2,
    fret: 5,
  });
  const b = board.update([pitch(64, true)], 2400)!;
  assert.equal(board.display.notes.length, 0);
  board.update([pitch(64)], 4900);
  assert.equal(board.display.notes[0]?.id, b.id);
  board.update([], 5300);
  assert.equal(board.display.notes.length, 0);
  assert.equal(board.refine(fit(b.id, 5300)), false);
  board.update([pitch(40)], 6000);
  assert.equal(board.display.notes[0]?.key, 40);
});

test("An early isolated fit cannot flash before the rest of a Poly strum", () => {
  const board = new LiveFrets(learned, rate);
  const a = board.update([pitch(64)], 512)!;
  board.update([pitch(64)], 1024);
  assert.ok(board.refine(fit(a.id, 1024)));
  assert.equal(board.display.notes.length, 0);
  board.update([pitch(64), pitch(59)], 1536);
  assert.deepEqual(
    board.display.notes.map((n) => n.position?.best),
    [{ string: 1, fret: 0 }],
  );
  board.update([pitch(64), pitch(59)], 2048);
  assert.deepEqual(
    board.display.notes.map((n) => n.position?.best),
    [
      { string: 1, fret: 0 },
      { string: 2, fret: 0 },
    ],
  );
  board.update([pitch(64)], 2560);
  assert.equal(board.display.notes[0]?.id, a.id);
  board.update([pitch(64), pitch(71)], 3072);
  assert.equal(board.display.notes.length, 1);
  board.update([], 3584);
  assert.equal(board.display.notes.length, 0);
});

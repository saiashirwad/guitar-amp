import { test } from "node:test";
import assert from "node:assert/strict";
import { start, closer } from "../scripts/harmony/choices.ts";
import {
  range,
  qualities,
  strings,
  voicings,
  register,
} from "../scripts/harmony/voicings.ts";
import { heldNote } from "../scripts/harmony/hum.ts";
import { single } from "../scripts/harmony/player.ts";
import { rate } from "../scripts/ear/listen.ts";

const modes = ["top", "bass"] as const;

test("Every offered shape spells the sound it reveals and preserves the anchor", () => {
  let count = 0;
  for (const mode of modes) {
    const [lo, hi] = range[mode];
    for (let key = lo; key <= hi; key++) {
      const all = voicings(key, mode);
      assert.ok(all.length >= 12);
      assert.equal(new Set(all.map((c) => c.name)).size, all.length);
      for (const c of all) {
        count++;
        const keys = c.frets.flatMap((n, i) => (n < 0 ? [] : [n + strings[i]]));
        assert.deepEqual(c.notes, keys);
        assert.equal(keys.at(mode === "top" ? -1 : 0), key);
        assert.ok(keys.every((n, i) => !i || n > keys[i - 1]));
        const fixed = single(c, key).flatMap((n, i) =>
          n < 0 ? [] : [strings[i] + n],
        );
        assert.deepEqual(fixed, [key]);
        const pressed = c.frets.filter((n) => n > 0);
        assert.ok(
          pressed.length <= 4 &&
            Math.max(...pressed) - Math.min(...pressed) <= 3,
        );
        const intervals = new Set(keys.map((k) => (k - keys[0]) % 12));
        const expected = qualities[c.quality];
        if (expected.length === 5) intervals.add(7);
        assert.deepEqual(intervals, new Set(expected));
      }
    }
  }
  console.log("Checked", count, "anchor and chord combinations");
});
test("A or B preserves the preferred chord, neither replaces both, even after exhausting a family", () => {
  for (const mode of modes) {
    const [lo, hi] = range[mode];
    for (let k = lo; k <= hi; k++) {
      let round = start(k, mode);
      for (let i = 0; i < 75; i++) {
        const index = i % 3 === 0 ? 0 : 1;
        const next = closer(round, index);
        assert.equal(next.pair[index], round.pair[index]);
        assert.ok(!round.pair.includes(next.pair[1 - index]));
        if (i % 4 === 3) {
          const other = start(k, mode, next.seen);
          assert.ok(other.pair.every((c) => !next.pair.includes(c)));
          round = other;
        } else round = next;
      }
    }
  }
});
test("Default pair keeps the same high D on the same string", () => {
  const { pair } = start(62, "top");
  assert.deepEqual(
    pair.map((c) => c.name),
    ["Cadd9", "B♭maj7"],
  );
  assert.deepEqual(
    pair.map((c) => c.frets),
    [
      [-1, 3, 2, 0, 3, -1],
      [-1, 1, 3, 2, 3, -1],
    ],
  );
});
test("A long sung pitch wins over a brief scoop and retains its pitch class", () => {
  const audio = Float32Array.from({ length: rate }, (_, i) => {
    const t = i / rate;
    const phase =
      t * 2 * Math.PI * (t < 0.15 ? 196 : 220) +
      0.35 * Math.sin(2 * Math.PI * 5 * t);
    return 0.1 * Math.sin(phase) + 0.035 * Math.sin(2 * phase);
  });
  assert.equal(heldNote(audio), 57);
  assert.throws(() => heldNote(new Float32Array(rate)));
  assert.throws(() => heldNote(audio.subarray(0, rate * 0.14)));
  for (let key = 30; key <= 95; key++) {
    for (const mode of modes) {
      const k = register(key, mode);
      assert.ok(k >= range[mode][0] && k <= range[mode][1]);
      assert.equal(k % 12, key % 12);
    }
  }
});

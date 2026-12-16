import assert from "node:assert/strict";
import test from "node:test";
import { strum } from "../scripts/harmony/sound.ts";

const shapes = [
  { frets: [0, 2, 2, 1, 0, 0], notes: [40, 47, 52, 56, 59, 64] },
  { frets: [-1, 5, 3, 5, 5, -1], notes: [50, 53, 60, 64] },
  { frets: [-1, 1, 0, 2, 1, -1], notes: [46, 50, 57, 60] },
  { frets: [-1, 6, 5, 7, 6, -1], notes: [51, 55, 62, 65] },
  { frets: [-1, -1, 17, 18, 19, 19], notes: [67, 73, 78, 83] },
];

// Project the signal onto the expected frequency in two adjacent Hann
// windows. A tuned, sustained fundamental should have minimal phase drift.
function component(samples: Float32Array, hz: number, start: number) {
  const size = 13440;
  let x = 0,
    y = 0;
  for (let i = 0; i < size; i++) {
    const phase = (2 * Math.PI * hz * (i + start)) / 48000;
    const sample =
      samples[i + start] * (1 - Math.cos((2 * Math.PI * i) / size));
    x += sample * Math.cos(phase);
    y += sample * Math.sin(phase);
  }
  return { x, y, mag: (2 * Math.hypot(x, y)) / size };
}

test("Strums keep each fretted note ringing at the indicated pitch", () => {
  for (const { frets, notes } of shapes) {
    const [left, right] = strum(frets);
    const mono = left.map((x, i) => (x + right[i]) * 0.5);
    for (const key of notes) {
      const hz = 440 * 2 ** ((key - 69) / 12);
      const a = component(mono, hz, 9600),
        b = component(mono, hz, 9600 + 13440);
      assert.ok(
        a.mag > 0.012 && b.mag > 0.008,
        "Missing sustained fundamental at " + key,
      );
      const drift =
        Math.atan2(b.x * a.y - a.x * b.y, a.x * b.x + a.y * b.y) /
        (0.28 * 2 * Math.PI);
      const cents = 1200 * Math.log2(1 + drift / hz);
      assert.ok(
        Math.abs(cents) < 4,
        "Detected pitch drift at " + key + " of " + cents + " cents",
      );
    }
  }
});

test("A/B chord samples have comparable levels, stereo space and a clean decay", () => {
  const levels = [];
  for (const { frets } of shapes) {
    const [left, right] = strum(frets);
    let power = 0,
      peak = 0,
      early = 0,
      late = 0,
      side = 0;
    assert.equal(left.length, 120000);
    assert.equal(right.length, left.length);
    for (let i = 0; i < left.length; i++) {
      const energy = (left[i] ** 2 + right[i] ** 2) / 2;
      peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
      power += energy;
      side += ((left[i] - right[i]) * 0.5) ** 2;
      if (i < 24000) early += energy;
      if (i >= 96000) late += energy;
    }
    levels.push(10 * Math.log10(power / left.length));
    assert.ok(peak > 0.2 && peak < 0.74);
    assert.ok(side / power > 0.002 && side / power < 0.15);
    assert.ok(early > 10 * late && late > 0);
    assert.equal(Math.abs(left.at(-1)!) + Math.abs(right.at(-1)!), 0);
  }
  assert.ok(Math.max(...levels) - Math.min(...levels) < 1);
});

test("A fully muted shape is silent and malformed grips are rejected", () => {
  assert.ok(
    strum([-1, -1, -1, -1, -1, -1]).every((channel) =>
      channel.every((x) => x === 0),
    ),
  );
  assert.throws(() => strum([1, 5]), RangeError);
  assert.throws(() => strum([0, 0, 1, 0, 0, 20]), RangeError);
});

import test from "node:test";
import assert from "node:assert/strict";
import { inspect, replay } from "../scripts/review.ts";
import { defaultGuitar } from "../src/midi/touch.ts";
import { Capture } from "../src/sessions/capture.ts";

test("recording transfers full blocks and the partial tail, preserving silence", () => {
  const messages: any[] = [];
  const port = {
    postMessage: (data: object, transfer: Transferable[] = []) =>
      messages.push(structuredClone(data, { transfer })),
  } as unknown as MessagePort;
  const capture = new Capture(port, 42, 128);
  capture.push(new Float32Array(49153).fill(0.25), 49153);
  capture.push(undefined, 128);
  capture.flush(true);
  assert.deepEqual(messages[0], { capture: 42, frame: 128 });
  assert.equal(messages[1].length, 49152);
  assert.equal(messages[2].length, 129);
  assert.equal(messages[2].done, true);
  const tail = new Float32Array(messages[2].buffer);
  assert.equal(tail[0], 0.25);
  assert.equal(tail[1], 0);
});
test("review flags brief octave returns and preserves bends", () => {
  const result = inspect(
    [
      [0, 144, 57, 70],
      [40, 224, 0, 64],
      [80, 128, 57, 0],
      [80, 144, 69, 60],
      [112, 128, 69, 0],
      [112, 144, 57, 72],
    ],
    300,
  );
  assert.equal(result.count, 3);
  assert.deepEqual(result.flags, [
    { ms: 80, note: "A4", length: 32, reason: "octave return" },
  ]);
});
test("replay follows MIDI mode changes and profile gain", () => {
  const samples = Float32Array.from(
    { length: 48000 },
    (_, i) => 0.15 * Math.sin((2 * Math.PI * 220 * i) / 48000),
  );
  const start = {
    tracking: null,
    guitar: defaultGuitar(),
    mode: "bend" as const,
    transpose: 0,
  };
  const result = inspect(
    replay(samples, 48000, start, [
      { ...start, ms: 250, tracking: "solo", transpose: 12 },
      { ...start, ms: 650 },
    ]),
    1000,
  );
  assert.equal(result.count, 1);
  assert.equal(result.notes[0].key, 69);
  assert.ok(result.notes[0].ms >= 250);
  assert.ok(result.notes[0].end >= 650 && result.notes[0].end < 655);
});

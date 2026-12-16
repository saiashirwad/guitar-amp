import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultGuitar, gain, learnGain, velocity } from "../src/midi/touch.ts";
import { Notes } from "../src/midi/notes.ts";
import { Listener } from "../src/midi/listener.ts";

test("Input calibration tolerates transient peaks and rejects silence and clipping", () => {
  const soft = defaultGuitar("single coil"),
    hot = defaultGuitar("active");
  soft.gainDb = learnGain([...Array(100).fill(0.07), 0.8]);
  hot.gainDb = learnGain(Array(100).fill(0.56));
  assert.ok(Math.abs(0.07 * gain(soft) - 0.28) < 0.01);
  assert.ok(Math.abs(0.56 * gain(hot) - 0.28) < 0.01);
  assert.throws(() => learnGain([0.05, 0.04]), /No clear input/);
  assert.throws(() => learnGain([...Array(20).fill(0.45), 1]), /Clipping/);
});
test("MIDI velocity responds to different picking levels and touch settings", () => {
  function peak(amplitude: number, sensitivity: number) {
    const listener = new Listener(48000, "solo");
    let top = 0;
    for (let frame = 0; frame < 16; frame++) {
      const p = listener.push(
        Float32Array.from(
          { length: 128 },
          (_, i) =>
            amplitude * Math.sin(((i + 128 * frame) * Math.PI * 440) / 48000),
        ),
        1,
      );
      if (p?.length) top = Math.max(top, velocity(p[0].velocity, sensitivity));
    }
    return top;
  }
  const quiet = peak(0.02, 50),
    hard = peak(0.3, 50);
  assert.ok(quiet > 0.05 && quiet < hard / 2 && hard < 1);
  assert.ok(peak(0.02, 90) > quiet && peak(0.02, 15) < quiet);
});
test("Bend mode preserves small vibrato, wide pitch motion and repicked note-on velocity", () => {
  const sent: number[][] = [];
  const notes = new Notes((m) => sent.push(m));
  for (const delta of [0, 0.07, -0.08, 0.12, 0.5, 1, 1.5, 2.11, 2.2, 2.25]) {
    const p = notes.update([{ midi: 60.12 + delta, velocity: 0.8 }], "bend", 0);
    assert.ok(Math.abs(p[0].midi - (60 + delta)) < 1e-5);
  }
  const n = notes.update(
    [{ midi: 62.4, velocity: 0.25, attack: true }],
    "bend",
    0,
  );
  assert.deepEqual(sent.at(-1), [144, 62, 32]);
  assert.equal(n[0].attack, true);
});

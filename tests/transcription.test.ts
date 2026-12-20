import { test } from "node:test";
import assert from "node:assert/strict";
import {
  detectorTuning,
  standard,
  tunings,
  validSetup,
} from "../src/midi/setup.ts";
import { hz, Notes } from "../src/midi/notes.ts";
import { fingering } from "../src/midi/fingering.ts";
import { StringLesson } from "../src/midi/string-lesson.ts";
import { ChordModel } from "../src/midi/chord.ts";
import { Transcriber, type PlayedNote } from "../src/midi/transcription.ts";
import { TabLog } from "../src/sessions/tab.ts";

function signal(key: number, rate: number, samples: number, stiff = 0.00005) {
  const audio = new Float32Array(samples);
  for (let h = 1; h <= 16; h++) {
    const w =
      (2 *
        Math.PI *
        hz(key) *
        h *
        Math.sqrt((1 + stiff * h * h) / (1 + stiff))) /
      rate;
    for (let i = 0; i < samples; i++) audio[i] += (0.18 / h) * Math.sin(w * i);
  }
  return audio;
}
test("Tuning profiles preserve physical order and shift the detector floor with the capo", () => {
  for (const open of Object.values(tunings)) {
    const setup = { open: [...open], capo: 2, frets: 24 };
    assert.ok(validSetup(setup));
    assert.equal(detectorTuning(setup).floorHz, hz(2 + Math.min(...open)));
    assert.equal(detectorTuning(setup).strings, open.length);
  }
  const s = standard();
  assert.ok(!validSetup({ ...s, stiffness: [0] }));
  assert.ok(!validSetup({ ...s, open: [40, 45, 50, 55, 59, Infinity] }));
  assert.ok(!validSetup({ ...s, capo: -1 }));
  assert.ok(!validSetup({ ...s, frets: 1 }));
});

test("Physical fingering reserves each string once and admits uncertainty for unisons", () => {
  const s = standard();
  const positions = fingering(
    s,
    [64, 64, 67, 40].map((key) => ({ key })),
  );
  assert.equal(new Set(positions.map((p) => p?.best.string)).size, 4);
  assert.equal(positions[0]?.confident, false);
  assert.equal(positions[3]?.confident, true);
  for (const [i, n] of [64, 64, 67, 40].entries()) {
    const p = positions[i]!.best;
    assert.equal(s.open.at(-p.string)! + p.fret, n);
  }
  assert.equal(fingering({ ...s, capo: 2 }, [{ key: 40 }])[0], null);
  const detuned = { open: [...tunings.DADGAD], frets: 22, capo: 0 };
  assert.deepEqual(
    fingering(
      detuned,
      detuned.open.map((key) => ({ key })),
    ).map((p) => p?.best.fret),
    [0, 0, 0, 0, 0, 0],
  );
});

test("The string lesson rejects a wrong note and clipping, then learns the right pluck", () => {
  const rate = 48000;
  const lesson = new StringLesson(rate);
  const mute = () => lesson.push(new Float32Array(4800), 45);
  mute();
  const wrong = lesson.push(signal(50, rate, 8000), 45);
  assert.match(wrong && "error" in wrong ? wrong.error : "", /Heard D3/);
  mute();
  const clipped = lesson.push(signal(45, rate, 8000).fill(1), 45);
  assert.match(clipped && "error" in clipped ? clipped.error : "", /Clipping/);
  mute();
  const correct = lesson.push(signal(45, rate, 8000), 45);
  assert.ok(
    correct &&
      "stiffness" in correct &&
      Math.abs(correct.stiffness - 0.00005) < 0.00002,
  );
});

test("A held chord may gain a quiet voice in tab while a single detector voice stays isolated", () => {
  const rate = 48000;
  const input = [55, 59, 62].map((key) => signal(key, rate, 16384));
  const block = input[0].map((v, i) => v + input[1][i] + input[2][i]);
  const model = new ChordModel(rate, 40, 86);
  assert.deepEqual(model.predict(new Float32Array(model.frame)), []);
  const render = (keys: number[]) => {
    const worker = new Transcriber({
      rate,
      setup: standard(),
      poly: true,
      threshold: 0,
    });
    const pitches = keys.map((midi) => ({ midi, velocity: 0.6 }));
    let notes: PlayedNote[] = [];
    for (let frame = 512; frame <= block.length; frame += 512) {
      const update = worker.push({
        frame,
        audio: block.subarray(frame - 512, frame),
      });
      worker.push({ frame, pitches });
      if (update) notes = update.notes;
      if (frame < rate * 0.128) assert.ok(!notes.some((n) => n.inferred));
    }
    assert.equal(pitches.length, keys.length);
    return notes;
  };
  assert.equal(render([55]).length, 1);
  assert.ok(render([55, 59]).some((n) => n.inferred && n.key === 62));
});

test("The take keeps the original anchor while updating the estimate and bend curve", () => {
  const log = new TabLog();
  const note: PlayedNote = {
    start: 48000,
    id: 1,
    velocity: 0.8,
    key: 64,
    midi: 64,
    inferred: false,
    position: null,
  };
  log.append({ frame: 48960, notes: [note] }, 48000, 1);
  log.append(
    {
      frame: 52800,
      notes: [
        {
          ...note,
          midi: 66,
          position: {
            best: { string: 2, fret: 5 },
            alternatives: [],
            confident: true,
          },
        },
      ],
    },
    48000,
    1,
  );
  assert.deepEqual(log.rows, [[0, 100, 64, 2, 5, 1, 102, 20, 0, 100, 200]]);
  log.append(
    { frame: 60000, notes: [{ ...note, start: 57000, inferred: true }] },
    48000,
    1,
  );
  assert.equal(log.rows.length, 2);
  assert.equal(log.rows[1][5], 2);
});

test("Eight input voices get eight independent output channels", () => {
  const messages: number[][] = [];
  const notes = new Notes((bytes) => messages.push(bytes));
  notes.update(
    tunings["8-string"].map((midi) => ({ midi, velocity: 0.7 })),
    "exact",
    0,
  );
  assert.deepEqual(
    messages
      .filter(([status]) => (status & 240) === 144)
      .map(([status]) => status & 15),
    [0, 1, 2, 3, 4, 5, 6, 7],
  );
  notes.stop();
  assert.equal(messages.filter(([status]) => (status & 240) === 128).length, 8);
});

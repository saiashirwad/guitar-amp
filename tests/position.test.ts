import assert from "node:assert/strict";
import test from "node:test";
import { attackStart } from "../src/midi/attack.ts";
import { Transcriber, type PlayedNote } from "../src/midi/transcription.ts";
import { hz } from "../src/midi/notes.ts";
import { estimatePosition, type Setup } from "../src/midi/position.ts";
import { Stretch, stretchFrames } from "../src/midi/stretch.ts";

const standard: Setup = {
  open: [40, 45, 50, 55, 59, 64],
  capo: 0,
  frets: 19,
  stiffness: [0.00014, 0.00008, 0.00005, 0.0001, 0.000032, 0.000012],
};

function stringSample(rate: number, midi: number, B: number) {
  const f0 = hz(midi + 0.13);
  return Float32Array.from({ length: stretchFrames(rate, midi) }, (_, i) => {
    let value = 0;
    for (let n = 1; n <= 20; n++) {
      const f = f0 * n * Math.sqrt((1 + B * n * n) / (1 + B));
      if (f > rate / 2) break;
      value += (0.15 / n) * Math.sin((2 * Math.PI * f * i) / rate + 0.3 * n);
    }
    return value;
  });
}

test("A single E4 can have five different positions, resolved by calibrated stiffness", () => {
  for (const rate of [44100, 48000, 96000]) {
    const detector = new Stretch(rate);
    const stiffness = standard.open.map((pitch, i) => {
      const fit = detector.fit(
        stringSample(rate, pitch, standard.stiffness![i]),
        pitch,
      );
      assert.ok(fit);
      return fit;
    });
    for (const [index, fret] of [0, 5, 9, 14, 19].entries()) {
      const B = standard.stiffness![5 - index] * 2 ** (fret / 6);
      const measured = detector.fit(stringSample(rate, 64, B), 64.13);
      assert.ok(measured);
      const result = estimatePosition(
        { ...standard, stiffness },
        64.13,
        measured,
      );
      assert.deepEqual(result?.best, { string: index + 1, fret });
      assert.equal(result?.alternatives.length, 4);
    }
  }
});

test("Calibration rejects short, non-finite, silent, noisy and partial-free audio", () => {
  const detector = new Stretch(48000);
  const pluck = stringSample(48000, 55, 0.0001);
  assert.equal(detector.fit(pluck.subarray(1), 55), null);
  assert.equal(detector.fit(pluck, Number.NaN), null);
  assert.equal(detector.fit(pluck.fill(0), 55), null);
  assert.equal(detector.fit(pluck.fill(Number.NaN), 55), null);
  assert.equal(detector.fit(pluck.fill(1), 55), null);
  const sine = Float32Array.from({ length: detector.frame }, (_, i) =>
    Math.sin((2 * Math.PI * 440 * i) / 48000),
  );
  assert.equal(detector.fit(sine, 69), null);
  let seed = 13;
  for (let pitch = 40; pitch <= 84; pitch += 4) {
    const noise = Float32Array.from(sine, () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 2 ** 32 - 0.5;
    });
    assert.equal(detector.fit(noise, pitch), null);
  }
});

test("Drop tuning, extended ranges, physical fret limits and capo-relative positions", () => {
  const detector = new Stretch(48000);
  const extended: Setup = {
    open: [30, 35, ...standard.open],
    capo: 0,
    frets: 24,
  };
  const low = stringSample(48000, 30, 0.0003);
  assert.equal(low.length, 3840);
  assert.equal(detector.fit(low.subarray(0, 1920), 30), null);
  const measured = detector.fit(low, 30);
  assert.ok(measured && Math.abs(Math.log(measured / 0.0003)) < 0.1);
  assert.deepEqual(estimatePosition(extended, 30)?.best, {
    string: 8,
    fret: 0,
  });
  const dropD = { ...standard, open: [38, 45, 50, 55, 59, 64] };
  assert.equal(estimatePosition(standard, 38), null);
  assert.deepEqual(estimatePosition(dropD, 38)?.best, { string: 6, fret: 0 });
  const capo = { ...dropD, capo: 2 };
  assert.equal(estimatePosition(capo, 38), null);
  assert.deepEqual(estimatePosition(capo, 40)?.best, { string: 6, fret: 0 });
  assert.deepEqual(estimatePosition(capo, 83)?.best, { string: 1, fret: 17 });
  assert.equal(estimatePosition(capo, 84), null);
  assert.equal(estimatePosition({ ...capo, capo: -1 }, 40), null);
});

test("Hand continuity may break ties but never establishes confidence", () => {
  const a = estimatePosition(standard, 64, null, { string: 3, fret: 9 });
  assert.deepEqual(a?.best, { string: 3, fret: 9 });
  assert.equal(a?.confident, false);
  const b = estimatePosition(standard, 64, 0.000012, { string: 3, fret: 9 });
  assert.deepEqual(b?.best, { string: 1, fret: 0 });
  assert.equal(b?.confident, true);
  const tied: Setup = {
    open: [45, 45],
    stiffness: [0.0001, 0.0001],
    capo: 0,
    frets: 24,
  };
  assert.equal(estimatePosition(tied, 45, 0.0001)?.confident, false);
  assert.equal(
    estimatePosition({ ...tied, stiffness: [0.0001] }, 45, 0.0001)?.confident,
    false,
  );
  assert.equal(estimatePosition(standard, 90), null);
});

test("Attack timing ignores a quiet line hum before the pluck", () => {
  const rate = 48000;
  const data = Float32Array.from(
    { length: 2496 },
    (_, i) => 0.0008 * Math.sin((2 * Math.PI * 60 * i) / rate),
  );
  data.set(
    Float32Array.from(
      { length: 960 },
      (_, i) => 0.015 * Math.sin((2 * Math.PI * 330 * i) / rate),
    ),
    1536,
  );
  const onset = attackStart(data, 0, data.length, rate);
  assert.ok(onset >= 1536 && onset < 1550);
  assert.equal(attackStart(data, 150, 150, rate), -1);
  assert.equal(attackStart(data.fill(0), 0, data.length, rate), -1);
});

test("A delayed position estimate stays attached to one voice throughout a bend and release", () => {
  const rate = 48000;
  const transcriber = new Transcriber({
    rate,
    setup: standard,
    threshold: 0,
    poly: false,
  });
  const signal = new Float32Array(512 * 22);
  // An E4 on the B string, followed by a continuous two-semitone bend.
  signal.set(stringSample(rate, 64, standard.stiffness![4] * 2 ** (5 / 6)));
  const displays: PlayedNote[] = [];
  for (let frame = 512; frame <= signal.length; frame += 512) {
    const display = transcriber.push({
      frame,
      audio: signal.subarray(frame - 512, frame),
    });
    if (display?.notes.length) displays.push(display.notes[0]);
    const bend = Math.max(0, 2 - Math.abs(frame / 512 - 13) * 0.25);
    transcriber.push({ frame, pitches: [{ midi: 64 + bend, velocity: 0.7 }] });
  }
  assert.ok(displays.length >= 6);
  assert.equal(displays[0].position?.confident, false);
  assert.deepEqual(displays.at(-1)?.position?.best, { string: 2, fret: 5 });
  assert.ok(displays.at(-1)?.position?.confident);
  assert.ok(Math.max(...displays.map((n) => n.midi)) >= 65.75);
  assert.ok(displays.every((n) => n.id === displays[0].id && n.key === 64));
  assert.ok(
    displays
      .filter((n) => n.midi > 64)
      .every(
        (n) => n.position?.best.fret === 5 && n.position.best.string === 2,
      ),
  );
});

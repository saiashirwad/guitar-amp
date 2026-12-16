import { test } from "node:test";
import assert from "node:assert/strict";
import { calibrate, duration } from "../src/midi/calibration.ts";
import { velocity } from "../src/midi/touch.ts";

function passage(rate: number, peak: number, muted = 0, soft = 0.15) {
  return Float32Array.from({ length: rate * duration }, (_, i) => {
    const t = i / rate;
    const hz = t < 2 ? 110 : t < 5 ? 220 : 330;
    return (
      (t < 2 ? muted : peak * (t < 5 ? soft : 1)) *
      Math.sin(2 * Math.PI * t * hz)
    );
  });
}

test("Calibration balances pickups, measures notes and separates hum from light picking", () => {
  const quiet = calibrate(passage(44100, 0.07), 44100);
  const hot = calibrate(passage(48000, 0.56, 0.008), 48000);
  assert.equal(quiet.gainDb, 12);
  assert.equal(hot.gainDb, -6);
  assert.ok(hot.threshold > quiet.threshold);
  for (const g of [quiet, hot]) {
    const { pitches, light, strong, noise } = g.calibration;
    assert.deepEqual(pitches, [57, 64]);
    assert.ok(
      light < strong &&
        light > g.threshold * 0.0035 &&
        noise < g.threshold * 0.0035,
    );
    assert.ok(Math.abs(velocity(light, g.sensitivity) - 0.3) < 0.03);
  }
});

test("Unreliable playing does not overwrite settings", () => {
  assert.throws(() => calibrate(passage(48000, 0), 48000), /No clear/);
  assert.throws(() => calibrate(passage(48000, 1), 48000), /Clipping/);
  assert.throws(() => calibrate(passage(48000, 0.5, 0, 0), 48000), /Too few/);
  assert.throws(
    () => calibrate(passage(48000, 0.5, 0.08), 48000),
    /background/,
  );
  assert.throws(() => calibrate(passage(48000, 0.5, 0, 1), 48000), /softly/);
});

test("Decaying plucks with overtones yield usable dynamics and a string range", () => {
  const rate = 48000;
  const notes = [40, 45, 50, 55, 59, 64];
  const input = Float32Array.from({ length: rate * duration }, (_, i) => {
    const t = i / rate - 2;
    if (t < 0) return 0;
    const midi = notes[Math.floor(t * 2) % 6];
    const age = t % 0.5;
    const x = 2 * Math.PI * 440 * 2 ** ((midi - 69) / 12) * age;
    return (
      (t < 3 ? 0.04 : 0.23) *
      Math.exp(-6 * age) *
      (Math.sin(x) + 0.6 * Math.sin(2 * x) + 0.21 * Math.sin(3 * x))
    );
  });
  const { calibration, sensitivity } = calibrate(input, rate);
  assert.deepEqual(calibration.pitches, notes);
  assert.ok(
    velocity(calibration.strong, sensitivity) >
      velocity(calibration.light, sensitivity) + 0.2,
  );
});

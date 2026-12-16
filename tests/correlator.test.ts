import { test } from "node:test";
import assert from "node:assert/strict";
import { compileCorrelator, createCorrelator } from "../src/midi/correlator.ts";
import { SoloTracker } from "../src/midi/solo.ts";

test("SIMD and JS produce identical variable-overlap correlations", async () => {
  const module = await compileCorrelator();
  assert.ok(module);
  const scalar = createCorrelator();
  const simd = createCorrelator(module);
  // A silently selected fallback would make the equality check meaningless.
  assert.ok(simd.wave.buffer === simd.score.buffer);
  assert.notEqual(createCorrelator(module).wave.buffer, simd.wave.buffer);
  for (const [first, last, overlap] of [
    [9, 239, 103],
    [9, 260, 112],
    [4, 31, 11],
    [0, 1023, 1024],
  ]) {
    const wave = Float64Array.from(
      { length: 2048 },
      (_, i) => Math.sin(i * 0.23) * 0.08 + Math.cos(i * i * 0.51) * 0.022,
    );
    for (const c of [scalar, simd]) {
      c.wave.set(wave);
      c.score.fill(-2);
      c.evaluate(first, last, overlap);
    }
    assert.deepEqual(simd.score, scalar.score);
  }
});

test("Solo SIMD preserves pitch, velocity and repick on every hop", async () => {
  const module = await compileCorrelator();
  assert.ok(module);
  for (const rate of [44100, 48000]) {
    const js = new SoloTracker(rate),
      wasm = new SoloTracker(rate, module);
    let phase = 0;
    const audio = Float32Array.from({ length: rate + 2048 }, (_, i) => {
      const t = (i - 2048) / rate;
      if (t < 0 || t > 0.9) return 0;
      phase +=
        (2 * Math.PI * (220 + 10 * Math.sin(2 * Math.PI * 5 * t))) / rate;
      return (
        (t < 0.45 ? 0.011 : 0.19) *
        (Math.sin(phase) + 0.3 * Math.sin(phase * 2))
      );
    });
    let voiced = 0,
      picks = 0;
    for (let end = 2304; end <= audio.length; end += 256) {
      const input = audio.subarray(end - 2048, end);
      const expected = js.analyze(input);
      assert.deepEqual(wasm.analyze(input), expected);
      if (expected.length) voiced++;
      if (expected[0]?.attack) picks++;
    }
    assert.ok(voiced > 120);
    assert.equal(picks, 1);
  }
});

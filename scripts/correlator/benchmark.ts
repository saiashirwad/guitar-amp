import { SoloTracker } from "../../src/midi/solo.ts";
import { compileCorrelator } from "../../src/midi/correlator.ts";
import { fixtures, rate } from "../lab/fixtures.ts";
import assert from "node:assert/strict";

const module = await compileCorrelator();
assert.ok(
  module,
  "WebAssembly SIMD128 is required to compare the two versions",
);
const recordings = fixtures().map(({ audio, name }) => {
  const padded = new Float32Array(audio.length + 2048);
  padded.set(audio, 2048);
  const frames = [];
  for (let i = 256; i <= audio.length; i += 256)
    frames.push(padded.subarray(i, i + 2048));
  return { name, frames };
});
// Compare every frame before timing either path.
let count = 0;
for (const { name, frames } of recordings) {
  const js = new SoloTracker(rate);
  const wasm = new SoloTracker(rate, module);
  for (const [i, frame] of frames.entries()) {
    assert.deepEqual(
      wasm.analyze(frame),
      js.analyze(frame),
      name + " frame " + i,
    );
    count++;
  }
}
console.log(
  count + " identical 256-sample hops in " + recordings.length + " fixtures",
);

function time(kernel?: WebAssembly.Module) {
  let elapsed = 0;
  for (const { frames } of recordings) {
    const detector = new SoloTracker(rate, kernel);
    const start = performance.now();
    for (const frame of frames) detector.analyze(frame);
    elapsed += performance.now() - start;
  }
  return (elapsed * 1000) / count;
}

const js = [],
  wasm = [];
for (let i = 0; i < 5; i++) {
  if (i % 2) js.push(time());
  wasm.push(time(module));
  if (!(i % 2)) js.push(time());
}
const median = (xs: number[]) => xs.sort((a, b) => a - b)[2];
console.log("Median µs/hop", {
  js: median(js),
  simd: median(wasm),
  speedup: median(js) / median(wasm),
});

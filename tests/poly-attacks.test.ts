import { spawnSync } from "node:child_process";
import test from "node:test";
import assert from "node:assert/strict";
import { analyze, truth } from "../scripts/lab/analysis.ts";
import { score } from "../scripts/lab/metrics.ts";
import { fixtures, rate } from "../scripts/lab/fixtures.ts";

test(
  "Poly identifies isolated repicks without retriggering bends or held chords",
  { skip: spawnSync("ffmpeg", ["-version"]).status !== 0 },
  () => {
    const material = fixtures();
    const repeated = material.find((f) => f.name === "Repeated picks")!;
    const measured = analyze(repeated, false);
    const result = score(measured, truth(repeated)!, rate);
    assert.equal(result.detected, 6);
    assert.equal(measured.frames.flat().filter((n) => n.attack).length, 5);

    // Check that octave recovery follows the newly struck strings and
    // does not turn ordinary harmonics into additional voices.
    for (const [name, attacks, minRecall] of [
      ["A major strum", 5, 0.92],
      ["Moving top voice", 3, 0.83],
    ] as const) {
      const fixture = material.find((f) => f.name === name)!;
      const measured = score(analyze(fixture, false), truth(fixture)!, rate);
      assert.equal(measured.detected, attacks, name);
      assert.ok(measured.precision > 0.92 && measured.recall > minRecall, name);
    }

    // Change the pick position within the audio hop, including the case
    // where the transient falls on the edge of the measurement window.
    let hits = 0;
    for (let offset = 0; offset < 512; offset += 32) {
      const audio = new Float32Array(repeated.audio.length + offset);
      audio.set(repeated.audio, offset);
      const trace = analyze({ ...repeated, audio }, false);
      const attacks = trace.frames.flatMap((frame, i) =>
        frame.filter((n) => n.attack).map(() => i * trace.hop),
      );
      for (const note of repeated.plucks!.slice(1)) {
        const start = note.start * rate + offset;
        const count = attacks.filter(
          (t) => t >= start && t < start + 0.06 * rate,
        ).length;
        assert.ok(count <= 1);
        hits += count;
      }
    }
    console.log("Poly repicks across hop offsets:", hits, "/80");
    assert.ok(hits >= 76, "expected at least 95% repicks, got " + hits + "/80");

    for (const fixture of material) {
      if (fixture === repeated) continue;
      assert.ok(
        !analyze(fixture, false)
          .frames.flat()
          .some((n) => n.attack),
        fixture.name,
      );
    }
  },
);

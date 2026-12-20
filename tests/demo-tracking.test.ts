import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";

test(
  "Every note and visible position in both all-fourths demos survives a change in audio block alignment",
  {
    skip: spawnSync("ffmpeg", ["-version"]).status !== 0,
  },
  () => {
    const reports = JSON.parse(
      execFileSync(process.execPath, ["scripts/transcription/demo-audit.ts"], {
        encoding: "utf8",
      }),
    );
    assert.equal(reports.length, 16);
    for (const r of reports) {
      const trace = [r.mode, r.rate, r.pad].join(" ");
      assert.deepEqual(r.extra, [], trace);
      assert.deepEqual(r.misses, [], trace);
      assert.equal(r.matched, r.mode === "solo" ? 16 : 18, trace);
      assert.equal(r.shown, r.matched, trace);
      assert.equal(r.switches, 0, trace);
      assert.equal(r.wrongStrings, 0, trace);
      assert.equal(r.stuck, 0, trace);
    }
  },
);

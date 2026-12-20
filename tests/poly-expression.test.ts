import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

test("Poly holds the accompaniment through vibrato, bends and slides without extra attacks", () => {
  const { totals, results } = JSON.parse(
    execFileSync(
      process.execPath,
      ["scripts/transcription/expression-check.ts"],
      { encoding: "utf8" },
    ),
  );
  assert.equal(totals.cases, 9);
  assert.equal(totals.exactAttacks, totals.cases);
  assert.equal(totals.missing, 0);
  assert.equal(totals.missingHeld, 0);
  assert.equal(totals.extraPitchFrames, 0);
  assert.equal(totals.stuck, 0);
  for (const r of results) {
    assert.ok(r.moving.firstMs !== null && r.moving.firstMs < 120, r.name);
    assert.ok(r.moving.p95Cents !== null && r.moving.p95Cents < 12, r.name);
    assert.equal(r.unwantedAttacks, 0, r.name);
  }
});

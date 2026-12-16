import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync, spawnSync } from "node:child_process";
import { listen, rate } from "../scripts/ear/listen.ts";
import { path, tuning, octaves } from "../scripts/ear/route.ts";
import { chord, guitar, harmony } from "../scripts/ear/sound.ts";
import { hz } from "../src/midi/notes.ts";
import { wave } from "../scripts/ear/wave.ts";

test("Hum sketch follows a soft vibrating line including a repeated pitch after a breath", () => {
  const keys = [48, 55, 60, 60, 57, 52];
  let phase = 0;
  const audio = Float32Array.from(
    { length: (keys.length * rate) / 2 },
    (_, i) => {
      const t = i / rate,
        age = t % 0.5;
      phase +=
        (2 *
          Math.PI *
          hz(keys[Math.floor(t * 2)] + 0.23 * Math.sin(2 * Math.PI * 5 * t))) /
        rate;
      return (
        Math.max(0, Math.min(1, age * 30, (0.36 - age) * 30)) *
        0.034 *
        (Math.sin(phase) + 0.31 * Math.sin(phase * 2))
      );
    },
  );
  assert.deepEqual(
    listen(audio).map((n) => n.key),
    keys,
  );
  assert.deepEqual(listen(new Float32Array(rate)), []);
});

test("Moving the hand changes the route, respecting standard tuning across all whole-line octave choices", () => {
  const keys = [60, 62, 64, 65, 62];
  assert.notDeepEqual(path(keys, 2), path(keys, 14));
  for (const octave of octaves(keys)) {
    for (const hand of [1, 5, 12, 20]) {
      const route = path(
        keys.map((n) => n + 12 * octave),
        hand,
      );
      route.forEach((s, i) => {
        assert.equal(tuning[s.string] + s.fret, keys[i] + 12 * octave);
        assert.ok(s.fret >= 0 && s.fret <= 22);
      });
    }
  }
  assert.deepEqual(octaves([30, 83]), []);
});
test("All ending shapes play the advertised root, third, seventh and ninth and retain the last pitch class", () => {
  for (let key = 48; key < 60; key++) {
    for (const color of ["Home", "Glow", "Ache"] as const) {
      const { root, shape } = chord(key, color);
      const third = color === "Home" ? 3 : 4;
      const seventh = color === "Home" ? 10 : 11;
      const notes = shape.flatMap((s, i) =>
        typeof s === "number" ? [tuning[5 - i] + s] : [],
      );
      assert.deepEqual(
        notes.map((n) => (n - root + 12) % 12),
        [0, third, seventh, 2],
      );
      assert.equal(
        (key - root + 12) % 12,
        { Home: 0, Glow: 4, Ache: 11 }[color],
      );
    }
  }
});
test(
  "Blues lead example preserves its nine stable pitches, with three distinct endings only after D",
  { skip: spawnSync("ffmpeg", ["-version"]).status !== 0 },
  async () => {
    const pcm = execFileSync(
      "ffmpeg",
      [
        "-loglevel",
        "error",
        "-i",
        "public/riffs/blues.mp3",
        "-t",
        "6.24",
        "-ar",
        String(rate),
        "-f",
        "f32le",
        "-",
      ],
      { maxBuffer: 2e6 },
    );
    const notes = listen(
      new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 4),
    );
    const keys = notes.map((n) => n.key);
    assert.deepEqual(keys, [81, 80, 79, 77, 79, 77, 74, 71, 74]);
    const line = guitar(notes, path(keys, 15), 6.24);
    const last = notes.at(-1)!;
    assert.ok(Math.abs(last.start - 3.36) < 0.06);
    assert.ok(
      line.every(Number.isFinite) && line.some((x) => Math.abs(x) > 0.02),
    );
    const copy = listen(line);
    assert.deepEqual(
      copy.map((n) => n.key),
      keys,
    );
    const bytes = new DataView(await wave(line).arrayBuffer());
    assert.equal(bytes.getUint32(24, true), rate);
    for (const color of ["Home", "Glow", "Ache"] as const) {
      const bed = harmony(last, 6.24, color);
      assert.ok(bed.subarray(0, last.start * rate).every((x) => x === 0));
      assert.ok(
        bed.some((x) => x > 0.08) && bed.every((x) => Math.abs(x) < 0.45),
      );
    }
  },
);

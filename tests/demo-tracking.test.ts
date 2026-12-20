import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";

import { Listener } from "../src/midi/listener.ts";
import { Notes } from "../src/midi/notes.ts";
import { detectorTuning, fourths } from "../src/midi/setup.ts";
import { arrangement } from "../scripts/transcription/fourths-phrases.ts";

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

test(
  "Six-string strums distinguish upper A and D from the same chord without those strings",
  {
    skip: spawnSync("ffmpeg", ["-version"]).status !== 0,
  },
  () => {
    const rate = 48000;
    const raw = execFileSync(
      "ffmpeg",
      [
        "-v",
        "error",
        "-i",
        "public/riffs/fourths-solo.mp3",
        "-ar",
        String(rate),
        "-f",
        "f32le",
        "-",
      ],
      { maxBuffer: 3 << 20 },
    );
    const audio = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
    // Mix the individual plucks into E2 A2 D3 A3 D4 G4. Skip the string
    // without moving its neighbors so the neighboring pick times stay fixed.
    const plucks = [0, 1, 2, 15, 13, 6];
    for (const ms of [8, 10])
      for (const omit of [null, 3, 4, 5]) {
        const expected = [40, 45, 50, 57, 62, 67].filter((_, i) => i !== omit);
        const signal = new Float32Array(rate / 2);
        plucks.forEach((beat, i) => {
          if (i === omit) return;
          const start = Math.round(beat * rate * arrangement.solo.beat);
          for (let j = 0; j < rate * 0.3; j++)
            signal[j + i * ms * 48] += audio[start + j] / 4;
        });
        const stream = new Listener(
          rate,
          "poly",
          undefined,
          detectorTuning(fourths()),
        );
        const on: number[] = [];
        const held = new Map<number, number>();
        const notes = new Notes(([op, k]) => {
          if ((op & 240) === 144) {
            on.push(k);
            held.set(op & 15, k);
          } else if ((op & 240) === 128) held.delete(op & 15);
        });
        const label = ms + " ms, omitted index " + omit;
        for (let i = 0; i + 128 <= signal.length; i += 128) {
          const hits = stream.push(signal.subarray(i, i + 128), 1);
          if (hits) notes.update(hits, "bend", 0);
          if (i === 8192)
            assert.deepEqual(
              [...held.values()].sort((a, b) => a - b),
              expected,
              label,
            );
        }
        assert.deepEqual(
          on.sort((a, b) => a - b),
          expected,
          label,
        );
        assert.equal(held.size, 0, label);
      }
  },
);

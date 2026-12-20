import { test } from "node:test";
import assert from "node:assert/strict";
import {
  detectorTuning,
  fourths,
  standard,
  tuningName,
  validSetup,
} from "../src/midi/setup.ts";
import { OpenStringTuner } from "../src/midi/tuner.ts";
import { defaultGuitar, withFourths } from "../src/midi/touch.ts";
import { estimatePosition } from "../src/midi/position.ts";
import { LiveFrets } from "../src/midi/live-frets.ts";
import { hz } from "../src/midi/notes.ts";
import { StringLesson } from "../src/midi/string-lesson.ts";
import { Listener } from "../src/midi/listener.ts";

test("Fresh fourths profiles have independent open pitches and legacy profiles remain untouched", () => {
  const a = defaultGuitar(),
    b = defaultGuitar();
  assert.ok(a.setup && validSetup(a.setup));
  assert.deepEqual(a.setup.open, [40, 45, 50, 55, 60, 65]);
  assert.equal(tuningName(a.setup), "All fourths");
  a.setup.open[4]--;
  assert.equal(tuningName(a.setup), "Custom");
  assert.deepEqual(b.setup, fourths());
  assert.deepEqual(standard().open, [40, 45, 50, 55, 59, 64]);
  const legacy = { name: "Old", gainDb: -6, sensitivity: 64, threshold: 10 };
  const old = {
    ...a,
    setup: { ...standard(), frets: 24, stiffness: Array(6).fill(0.00005) },
  };
  const profiles = { list: [legacy, old], selected: 1 };
  const pristine = structuredClone(profiles);
  const added = withFourths(profiles);
  assert.deepEqual(profiles, pristine);
  assert.equal(added.selected, 2);
  assert.deepEqual(added.list[2].setup, { ...fourths(), frets: 24 });
  assert.equal(withFourths({ ...added, selected: 0 }).selected, 2);
  assert.equal(withFourths(added).list.length, 3);
  assert.equal(withFourths({ list: [legacy], selected: 0 }).list[1].gainDb, -6);
});

test("Every fourth moves five frets, including G to C, on both sides of a capo", () => {
  for (const capo of [0, 3]) {
    const s = { ...fourths(), capo };
    const t = detectorTuning(s);
    assert.equal(t.lowestKey, 40 + capo);
    assert.equal(t.highestKey, 87);
    for (let string = 1; string <= 5; string++) {
      const key = s.open.at(-string)! + capo;
      const opts = estimatePosition(s, key)!;
      assert.deepEqual(opts.best, { string, fret: 0 });
      assert.ok(
        opts.alternatives.some((p) => p.string === string + 1 && p.fret === 5),
      );
    }
    const live = new LiveFrets(s, 48000);
    const chord = [55, 60, 65].map((key) => ({
      midi: key + capo,
      velocity: 0.65,
    }));
    live.update(chord, 512);
    assert.deepEqual(
      live.current.notes.map((n) => n.position?.best),
      [
        { string: 3, fret: 0 },
        { string: 2, fret: 0 },
        { string: 1, fret: 0 },
      ],
    );
  }
});

function pluck(key: number, rate: number) {
  const x = new Float32Array(Math.ceil(0.4 * rate));
  const f = hz(key);
  for (let i = 0; i < x.length; i++)
    for (let n = 1; n <= 12; n++) {
      const arg =
        (2 * Math.PI * f * n * i * Math.sqrt(1 + 0.00006 * n * n)) / rate;
      x[i] += (0.12 * Math.sin(arg)) / n;
    }
  return x;
}

test("Tuner follows each target in cents without transposing the guitar", () => {
  for (const rate of [44100, 48000, 96000]) {
    const s = fourths();
    for (const [i, target] of s.open.entries()) {
      for (const cents of [-18, 0, 14]) {
        const tuner = new OpenStringTuner(rate, s);
        const pcm = pluck(target + cents / 100, rate);
        let last;
        for (let j = 0; j < pcm.length; j += 1024) {
          const value = tuner.push(pcm.subarray(j, j + 1024));
          if (value !== undefined) last = value;
        }
        assert.equal(last?.string, 6 - i);
        assert.equal(last?.target, target);
        assert.ok(
          Math.abs(last.cents - cents) <= 2,
          JSON.stringify({ target, cents, last, rate }),
        );
        assert.equal(tuner.push(new Float32Array(rate / 4)), null);
      }
    }
  }
});

test("Standard B and E read a semitone flat and cannot calibrate C and F", () => {
  const rate = 48000;
  for (const target of [60, 65]) {
    const pcm = pluck(target - 1, rate);
    const tuner = new OpenStringTuner(rate, fourths());
    const reading = tuner.push(pcm)!;
    assert.equal(reading.target, target);
    assert.ok(Math.abs(reading.cents + 100) <= 2);
    const lesson = new StringLesson(rate);
    lesson.push(new Float32Array(4000), target);
    const wrong = lesson.push(pcm, target);
    assert.ok(wrong && "error" in wrong && wrong.error.includes("Heard"));
    lesson.push(new Float32Array(4000), target);
    const right = lesson.push(pluck(target, rate), target);
    assert.ok(right && "stiffness" in right);
  }
});

test("All open fourths pitches reach both listeners at device sample rates", () => {
  for (const rate of [44100, 48000, 96000])
    for (const mode of ["solo", "poly"] as const) {
      const setup = fourths();
      const listener = new Listener(
        rate,
        mode,
        undefined,
        detectorTuning(setup),
      );
      for (const key of setup.open) {
        const pcm = pluck(key, rate);
        let held: number[] = [];
        for (let i = 0; i < pcm.length; i += 128) {
          const result = listener.push(pcm.subarray(i, i + 128), 1);
          if (result) held = result.map((p) => Math.round(p.midi));
        }
        assert.deepEqual(held, [key], mode + " " + rate + " Hz " + key);
        for (let i = 0; i < rate * 0.25; i += 128) {
          const result = listener.push(new Float32Array(128), 1);
          if (result) held = result.map((p) => p.midi);
        }
        assert.deepEqual(held, []);
      }
    }
});

test("Only an isolated pick can anchor a later arpeggio to the calibrated string", () => {
  const setup = {
    ...fourths(),
    stiffness: [0.0007, 0.0004, 0.0003, 0.00017, 0.00007, 0.000021],
  };
  const pitch = (midi: number) => ({ midi, velocity: 0.6 });
  for (const delay of [48, 150]) {
    const board = new LiveFrets(setup, 48000);
    const pick = board.update([pitch(65)], 1024)!;
    // A fit pointing to the C string at fret five can be contaminated by
    // partials from a strum that has yet to confirm all three notes.
    board.refine({
      id: pick.id,
      frame: 1024,
      stiffness: setup.stiffness[4] * 2 ** (5 / 6),
    });
    assert.equal(board.current.notes[0].position?.best.string, 2);
    board.update([65, 60, 55].map(pitch), 1024 + delay * 48);
    const placement = board.current.notes[0].position!;
    assert.equal(placement.confident, delay === 150);
    assert.deepEqual(
      placement.best,
      delay === 150 ? { string: 2, fret: 5 } : { string: 1, fret: 0 },
    );
  }
});

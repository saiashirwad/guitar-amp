import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { SoloTracker } from "../src/midi/solo.ts";

const hop = 256;
function track(samples: Float32Array, rate = 48000) {
  const padded = new Float32Array(samples.length + 2048);
  padded.set(samples, 2048);
  const tracker = new SoloTracker(rate);
  const frames = [];
  for (let end = 2048 + hop; end <= padded.length; end += hop) {
    const pitch = tracker.analyze(padded.subarray(end - 2048, end))[0];
    frames.push({ time: (end - 2048) / rate, pitch });
  }
  return frames;
}

for (const rate of [44100, 48000]) {
  test("Solo attack timing and octave rejection at " + rate, () => {
    const profiles = [
      [1],
      [1, 0.5, 0.25, 0.12, 0.1],
      [0.3, 1, 0.3, 0.4],
      [0.2, 0.5, 1, 0.3],
      [0.2, 1, 0.1],
      [0.1, 0.4, 0.3, 0.4, 0.5, 0.2, 0.1],
    ];
    for (const [midi, deadline] of [
      [40, 32],
      [45, 25],
      [50, 20],
      [55, 20],
      [59, 20],
      [64, 20],
      [69, 20],
      [76, 20],
      [82, 20],
    ]) {
      const hz = 440 * 2 ** ((midi - 69) / 12);
      for (const weights of profiles) {
        for (const offset of [0, 64, 128, 192]) {
          const samples = Float32Array.from({ length: 3072 }, (_, i) => {
            const t = (i - offset) / rate;
            if (t < 0) return 0;
            return (
              0.15 *
              (1 - Math.exp(-t * 1800)) *
              weights.reduce(
                (v, w, j) =>
                  v + w * Math.sin(t * hz * (j + 1) * 2 * Math.PI + 0.23 * j),
                0,
              )
            );
          });
          const detected = track(samples, rate).filter((f) => f.pitch);
          assert.ok(detected.length > 0);
          const latency = 1000 * (detected[0].time - offset / rate);
          assert.ok(
            latency <= deadline,
            "note " + midi + " after " + latency + " ms",
          );
          for (const { pitch } of detected)
            assert.ok(Math.abs(pitch.midi - midi) < 0.45);
          assert.ok(Math.abs(detected.at(-1)!.pitch.midi - midi) < 0.05);
        }
      }
    }
  });
}

test("Solo follows vibrato and a two-semitone bend without retriggering", () => {
  let phase = 0;
  function pitch(t: number) {
    return (
      64 +
      Math.min(2, Math.max(0, t - 0.1) * 5) +
      0.25 * Math.sin(2 * Math.PI * 6 * t)
    );
  }
  const samples = Float32Array.from({ length: 48000 }, (_, i) => {
    phase += ((Math.PI * 440) / 24000) * 2 ** ((pitch(i / 48000) - 69) / 12);
    return 0.08 * Math.sin(phase) + 0.04 * Math.sin(2 * phase);
  });
  for (const frame of track(samples)) {
    if (frame.time < 0.02) continue;
    assert.ok(frame.pitch);
    assert.ok(!frame.pitch.attack);
    assert.ok(Math.abs(frame.pitch.midi - pitch(frame.time)) < 0.19);
  }
});

test("Solo registers a repeated pluck, responds to dynamics and closes on silence", () => {
  const samples = Float32Array.from({ length: 48000 }, (_, i) => {
    const t = i / 48000;
    if (t > 0.85) return 0;
    const envelope =
      t < 0.4 ? 0.012 * Math.exp(-t * 3) : 0.35 * Math.exp(-(t - 0.4) * 3);
    return envelope * Math.sin(2 * Math.PI * 220 * t);
  });
  const frames = track(samples);
  const picks = frames.filter((f) => f.pitch?.attack);
  assert.equal(picks.length, 1);
  assert.ok(picks[0].time >= 0.4 && picks[0].time < 0.43);
  assert.ok(picks[0].pitch.velocity > frames[8].pitch.velocity * 3);
  assert.ok(picks[0].pitch.velocity < 0.99);
  assert.ok(!frames.at(-1)?.pitch);
});

test("Solo rejects hiss and sub-gate input", () => {
  let seed = 23;
  const samples = Float32Array.from({ length: 32768 }, (_, i) => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return i < 16384
      ? 0.006 * (seed / 2 ** 32 - 0.5)
      : 0.0003 * Math.sin((2 * Math.PI * 330 * i) / 48000);
  });
  assert.ok(track(samples).every((f) => !f.pitch));
});

test(
  "Solo recording spot checks at the live hop size",
  { skip: spawnSync("ffmpeg", ["-version"]).status !== 0 },
  () => {
    for (const [name, landmarks] of Object.entries({
      bend: [
        [0.266, 73.1],
        [0.85, 75.8],
        [1.16, 73.2],
      ],
      blues: [
        [1.34, 79],
        [1.8, 77],
      ],
      "low-riff": [
        [0.85, 40],
        [1.35, 40],
      ],
      solo: [
        [0.3, 82.7],
        [1.1, 82.7],
      ],
      jazz: [
        [0.18, 66],
        [0.8, 67],
      ],
    })) {
      const raw = execFileSync("ffmpeg", [
        "-loglevel",
        "error",
        "-i",
        "public/riffs/" + name + ".mp3",
        "-t",
        "2",
        "-ac",
        "1",
        "-ar",
        "48000",
        "-f",
        "f32le",
        "-",
      ]);
      const frames = track(
        new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4),
      );
      for (const [time, note] of landmarks) {
        const pitch = frames.find((f) => f.time >= time)?.pitch;
        assert.ok(
          pitch && Math.abs(pitch.midi - note) < 0.4,
          name + " " + time + "s, got " + pitch?.midi,
        );
      }
    }
  },
);

test("Solo detects a quiet repick after a louder note without retriggering on a dip alone", () => {
  const samples = Float32Array.from({ length: 48000 }, (_, i) => {
    const t = i / 48000;
    const age = t - 0.4;
    const strike = Math.min(1, Math.abs(age) / (age < 0 ? 0.012 : 0.0015));
    const dip = 1 - 0.7 * Math.max(0, 1 - Math.abs(t - 0.7) / 0.014);
    const tone = Math.sin(2 * Math.PI * 220 * t);
    const pick =
      age > 0
        ? 0.06 * Math.sin(2 * Math.PI * 7800 * t) * Math.exp(-age * 400)
        : 0;
    return strike * dip * (age < 0 ? 0.2 * tone : 0.064 * (tone + pick));
  });
  const frames = track(samples);
  const attacks = frames.filter((f) => f.pitch?.attack);
  assert.equal(attacks.length, 1);
  assert.ok(attacks[0].time >= 0.4 && attacks[0].time < 0.43);
  assert.ok(attacks[0].pitch.velocity < frames[20].pitch.velocity);
});

test("Solo follows a bending high E over a quieter ringing A", () => {
  let phase = 0;
  const bend = (t: number) => Math.max(0, t - 0.2) * 4;
  const samples = Float32Array.from({ length: 24000 }, (_, i) => {
    const t = i / 48000;
    phase += (2 * Math.PI * 330 * 2 ** (bend(t) / 12)) / 48000;
    const ring = Math.min(1, t * 20) * Math.sin(2 * Math.PI * 110 * t);
    return 0.12 * (Math.sin(phase) + 0.3 * ring);
  });
  for (const { time, pitch } of track(samples)) {
    if (time < 0.03) continue;
    assert.ok(pitch && Math.abs(pitch.midi - 64 - bend(time)) < 0.45);
    assert.ok(!pitch.attack);
  }
});

test("Solo ignores a brief third harmonic on damping but accepts a soft new note after a rest", () => {
  const samples = Float32Array.from({ length: 24000 }, (_, i) => {
    const t = i / 48000;
    if (t < 0.2) return 0.24 * Math.sin(2 * Math.PI * 220 * t);
    if (t < 0.222) return 0.018 * Math.sin(2 * Math.PI * 660 * t);
    if (t < 0.3) return 0;
    return 0.019 * Math.sin(2 * Math.PI * 330 * t);
  });
  const frames = track(samples);
  for (const { time, pitch } of frames) {
    if (time < 0.3 && pitch) assert.equal(Math.round(pitch.midi), 57);
    if (time >= 0.32) assert.equal(Math.round(pitch?.midi ?? 0), 64);
  }
  assert.ok(
    frames.some(({ time, pitch }) => time > 0.24 && time < 0.3 && !pitch),
  );
});

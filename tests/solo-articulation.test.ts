import { test } from "node:test";
import assert from "node:assert/strict";
import { Notes } from "../src/midi/notes.ts";
import { SoloTracker } from "../src/midi/solo.ts";

function track(
  rate: number,
  duration: number,
  sample: (time: number) => number,
) {
  const tracker = new SoloTracker(rate);
  const audio = new Float32Array(tracker.window + duration * rate);
  for (let i = tracker.window; i < audio.length; i++)
    audio[i] = sample((i - tracker.window) / rate);
  const frames = [];
  for (let end = tracker.window + 256; end <= audio.length; end += 256) {
    const [pitch] = tracker.analyze(audio.subarray(end - tracker.window, end));
    frames.push({ time: (end - tracker.window) / rate, pitch });
  }
  return frames;
}

test("Solo hears a repick of a bright G4 at the same volume", () => {
  const hz = 440 * 2 ** (-2 / 12);
  const frames = track(48000, 0.5, (t) => {
    const age = t - 0.25;
    const phase = 2 * Math.PI * hz * t + (age < 0 ? 0 : 2);
    const envelope = Math.min(1, Math.abs(age) / (age < 0 ? 0.01 : 0.001));
    const harmonic = (age < 0 ? 0.1 : 0.22) * Math.sin(4 * phase);
    return 0.1 * envelope * (Math.sin(phase) + harmonic);
  });
  const picks = frames.filter(({ pitch }) => pitch?.attack);
  assert.equal(picks.length, 1);
  assert.ok(picks[0].time >= 0.25 && picks[0].time < 0.28);
  for (const { time, pitch } of frames)
    if (time > 0.02) assert.equal(Math.round(pitch?.midi ?? 0), 67);
});

for (const rate of [44100, 48000]) {
  test("Solo follows F6 up a whole step at " + rate, () => {
    const midi = (t: number) => 89 + Math.min(2, Math.max(0, t - 0.2) * 4);
    let phase = 0;
    const frames = track(rate, 0.8, (t) => {
      phase += (2 * Math.PI * 440 * 2 ** ((midi(t) - 69) / 12)) / rate;
      return 0.1 * (Math.sin(phase) + 0.3 * Math.sin(2 * phase));
    });
    const keys: number[] = [];
    const stream = new Notes(([status, key]) => {
      if (status === 0x90) keys.push(key);
    });
    for (const { time, pitch } of frames) {
      stream.update(pitch ? [pitch] : [], "bend", 0);
      if (time < 0.02) continue;
      assert.ok(pitch && !pitch.attack);
      assert.ok(Math.abs(pitch.midi - midi(time)) < 0.1);
    }
    assert.deepEqual(keys, [89]);
  });
}

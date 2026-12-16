import { execFileSync } from "node:child_process";
import { riffs } from "../../src/riffs.ts";
import { hz } from "../../src/midi/notes.ts";

export const rate = 48000;
export interface Pluck {
  start: number;
  duration: number;
  key: number;
  strength: number;
  bend?: number;
  vibrato?: number;
}
export interface Fixture {
  name: string;
  description: string;
  audio: Float32Array;
  plucks?: Pluck[];
}

export function frequencyTrace(p: Pluck, seconds: number) {
  const age = seconds - p.start;
  // A whole-step scoop, hold, and release, with vibrato developing gradually.
  const progress = (x: number) =>
    0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, x)));
  const bend = progress((age - 0.16) / 0.31) - progress((age - 1.15) / 0.23);
  const flutter =
    Math.sin(2 * Math.PI * 5.6 * age) * progress((age - 0.22) / 0.24);
  return p.key + (p.bend ?? 0) * bend + (p.vibrato ?? 0) * flutter;
}

function phrase(name: string, description: string, plucks: Pluck[]): Fixture {
  const length = Math.ceil(
    (Math.max(...plucks.map((p) => p.start + p.duration)) + 0.23) * rate,
  );
  const audio = new Float32Array(length);
  let seed = 971;
  for (const note of plucks) {
    let phase = 0;
    const first = Math.round(note.start * rate);
    for (let j = 0; j < Math.round(rate * note.duration); j++) {
      const age = j / rate;
      const f = hz(frequencyTrace(note, note.start + age));
      phase += (2 * Math.PI * f) / rate;
      let value = 0;
      // Pick and pickup position weight the string's partials separately.
      for (let n = 1; n <= 14; n++) {
        if (n * f > rate / 2) break;
        value +=
          (Math.sin(0.23 * Math.PI * n) *
            Math.sin(0.37 * Math.PI * n) *
            Math.sin(phase * n) *
            Math.exp(-age * (1.35 + 0.35 * n))) /
          n;
      }
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      value += (seed / 2 ** 32 - 0.5) * 0.22 * Math.exp(-age * 230);
      const envelope = Math.min(1, age / 0.0015, (note.duration - age) / 0.012);
      audio[first + j] += 0.4 * value * envelope * note.strength;
    }
  }
  return { name, description, audio, plucks };
}

function recording(name: string, file: string, description: string): Fixture {
  const pcm = execFileSync(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-i",
      file,
      "-ac",
      "1",
      "-ar",
      String(rate),
      "-f",
      "f32le",
      "-",
    ],
    { maxBuffer: 16e6 },
  );
  return {
    name,
    description,
    audio: new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4),
  };
}

export function fixtures(): Fixture[] {
  return [
    phrase(
      "Bend + release",
      "D4 bends up two semitones, then releases with a light vibrato.",
      [
        {
          key: 62,
          duration: 1.67,
          start: 0.15,
          bend: 2,
          vibrato: 0.15,
          strength: 0.9,
        },
      ],
    ),
    phrase("Vibrato", "A4 with ±38 cents of vibrato at 5.6 Hz.", [
      { key: 69, duration: 1.72, start: 0.15, vibrato: 0.38, strength: 0.85 },
    ]),
    phrase(
      "Repeated picks",
      "Alternating hard and soft attacks on the same pitch.",
      [0.85, 0.32, 0.76, 0.21, 0.97, 0.56].map((strength, i) => ({
        key: 57,
        duration: 0.255,
        start: 0.15 + i * 0.255,
        strength,
      })),
    ),
    phrase(
      "Low to high",
      "Single plucks across the open strings.",
      [40, 45, 50, 55, 59, 64].map((key, i) => ({
        key,
        start: 0.18 + i * 0.39,
        duration: 0.35,
        strength: 0.76,
      })),
    ),
    phrase(
      "A major strum",
      "Five strings, each struck 18 ms after the previous one.",
      [45, 52, 57, 61, 64].map((key, i) => ({
        key,
        duration: 1.32,
        start: 0.15 + i * 0.018,
        strength: 0.57,
      })),
    ),
    phrase(
      "Moving top voice",
      "Two sustained low strings under a bend on the high string.",
      [45, 52, 64].map((key, i) => ({
        key,
        start: 0.15 + i * 0.025,
        duration: 1.55,
        strength: 0.71,
        bend: i === 2 ? 2 : 0,
      })),
    ),
    recording("Demo riff", "src/guitar.mp3", "Recorded Les Paul Junior DI."),
    ...riffs.map((r) =>
      recording(
        r.name,
        "public" + r.url,
        "Recorded excerpt. See docs/riffs.md for the source and listening notes.",
      ),
    ),
  ];
}

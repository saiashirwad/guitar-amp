// Adapted from Guitar-TECHS P1 (CC BY 4.0). Run with the extracted 48 kHz
// directinput_allsinglenotes.wav. See docs/fourths.md for provenance.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { detectorTuning, fourths } from "../../src/midi/setup.ts";
import { StringLesson } from "../../src/midi/string-lesson.ts";
import { Listener, type ListenMode } from "../../src/midi/listener.ts";

const rate = 48000;
const wav = execFileSync(
  "ffmpeg",
  [
    "-v",
    "error",
    "-i",
    process.argv[2],
    "-f",
    "f32le",
    "-ac",
    "1",
    "-ar",
    String(rate),
    "-",
  ],
  { maxBuffer: 128 << 20 },
);
const source = new Float32Array(wav.buffer, wav.byteOffset, wav.byteLength / 4);
if (source.length !== 552 * rate)
  throw Error("Expected the complete P1 direct input");
const setup = fourths();
type Shape = [string: number, fret: number][];
const rms = (data: Float32Array) =>
  Math.sqrt(data.reduce((s, n) => s + n * n, 0) / data.length);
function pluck(string: number, fret: number, seconds: number) {
  // 23 notes per string at 4-second intervals. Locate a steep rise in
  // 5 ms RMS near the annotated beat, retaining a short attack lead-in.
  const beat = ((6 - string) * 23 + fret) * 4 * rate;
  let previous = 0,
    best = 0,
    start = 0;
  for (let i = Math.max(0, beat - rate / 4); i < beat + rate / 4; i += 240) {
    const level = rms(source.subarray(i, i + 240));
    if (level - previous > best) {
      best = level - previous;
      start = Math.max(0, i - 240);
    }
    previous = level;
  }
  const speed = string < 3 ? 2 ** (1 / 12) : 1;
  const data = Float32Array.from(
    { length: Math.round(rate * seconds) },
    (_, i) => {
      const x = start + i * speed,
        j = Math.floor(x);
      return source[j] + (source[j + 1] - source[j]) * (x - j);
    },
  );
  const gain = 0.075 / rms(data.subarray(0, rate / 5));
  return data.map(
    (x, i) => x * gain * Math.min(1, i / 32, (data.length - 1 - i) / 2400),
  );
}
// Derive the demo's six material estimates from audio with the same lesson
// used by a connected player. The browser never receives an event sequence.
const stiffness = setup.open.map((key, i) => {
  const lesson = new StringLesson(rate);
  lesson.push(new Float32Array(4000), key);
  const result = lesson.push(pluck(6 - i, 0, 0.24), key);
  if (!result || "error" in result) throw Error("Missing open tone " + key);
  return result.stiffness;
});
writeFileSync(
  "src/fourths-strings.json",
  JSON.stringify(stiffness, null, 2) + "\n",
);

function render(mode: ListenMode, shapes: Shape[], beat: number) {
  const frames = Math.round(beat * rate);
  const mix = new Float32Array(frames * shapes.length);
  shapes.forEach((shape, i) =>
    shape.forEach(([string, fret], j) => {
      const data = pluck(
        string,
        fret,
        beat - (shape.length === 1 ? 0.04 : 0.13),
      );
      const offset = i * frames + 480 + j * 720;
      for (let k = 0; k < data.length; k++)
        mix[offset + k] += data[k] / Math.sqrt(shape.length);
    }),
  );
  const file = "public/riffs/fourths-" + mode + ".mp3";
  const peak = mix.reduce((p, x) => Math.max(p, Math.abs(x)), 0);
  execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-f",
      "f32le",
      "-ar",
      String(rate),
      "-ac",
      "1",
      "-i",
      "-",
      "-c:a",
      "libmp3lame",
      "-b:a",
      "160k",
      "-y",
      file,
    ],
    { input: mix.map((x) => (x * 0.77) / peak) },
  );
  // Check decoded audio, including MP3's attack smearing.
  const decoded = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", file, "-f", "f32le", "-"],
    { maxBuffer: 4 << 20 },
  );
  const data = new Float32Array(
    decoded.buffer,
    decoded.byteOffset,
    decoded.byteLength / 4,
  );
  const detector = new Listener(rate, mode, undefined, detectorTuning(setup));
  let held: number[] = [];
  for (let i = 0; i + 128 <= data.length; i += 128) {
    const pitches = detector.push(data.subarray(i, i + 128), 1);
    if (pitches)
      held = pitches.map((p) => Math.round(p.midi)).sort((a, b) => a - b);
    if (i % frames >= 0.2 * rate && i % frames < 0.2 * rate + 128) {
      const shape = shapes[Math.floor(i / frames)];
      const expected = shape.map(([s, f]) => setup.open[6 - s] + f);
      console.log(mode, shape, expected, held);
      if (String(expected) !== String(held)) process.exitCode = 1;
    }
  }
}

const line: Shape[number][] = [
  [6, 0],
  [5, 0],
  [4, 0],
  [3, 0],
  [2, 0],
  [1, 0],
  [1, 2],
  [1, 4],
  [1, 7],
  [1, 4],
  [1, 2],
  [1, 0],
  [2, 4],
  [2, 2],
  [2, 0],
  [3, 2],
];
render(
  "solo",
  line.map((note) => [note]),
  0.48,
);
const chords = [
  [2, 0, 0],
  [2, 2, 0],
  [4, 2, 2],
  [5, 4, 2],
  [4, 2, 2],
  [0, 0, 0],
];
render(
  "poly",
  chords.map((frets) => frets.map((f, i) => [3 - i, f])),
  1.44,
);

// Prepare EGFxSet and Guitar-TECHS single-note manifests as in this folder's
// README. Run node scripts/transcription/evaluate-position.ts <scratch>.
// Uses no tablature model. Labels are only used by the scorer and open lesson.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compileCorrelator } from "../../src/midi/correlator.ts";
import { Listener } from "../../src/midi/listener.ts";
import type { Setup } from "../../src/midi/position.ts";
import { standard, detectorTuning } from "../../src/midi/setup.ts";
import { LiveFrets, type Fit } from "../../src/midi/live-frets.ts";
import { PickFit } from "../../src/midi/pick-fit.ts";
import type { PlayedNote } from "../../src/midi/transcription.ts";
import { StringLesson } from "../../src/midi/string-lesson.ts";

interface Clip {
  path: string;
  pickup: string;
  fret: number;
  string: number;
  onset: number;
  midi: number;
}

const root = process.argv[2] ?? ".";
const rate = 48000;
const kernel = await compileCorrelator();

function audio(folder: string, clip: Clip) {
  const pcm = new Float32Array(
    Uint8Array.from(readFileSync(join(folder, clip.path))).buffer,
  );
  // EGFxSet recordings are normalized up to 0 dBFS. Leave 6 dB of headroom
  // on both datasets, avoiding the lesson's clipping check on valid plucks.
  return pcm.map((x) => x * 0.5);
}

function setupFor(folder: string, clips: Clip[]) {
  const setup = standard();
  const lesson = new StringLesson(rate);
  const silence = new Float32Array(128);
  setup.stiffness = setup.open.map((target, i) => {
    const clip = clips.find(
      (c) => c.fret === 0 && c.string === setup.open.length - i,
    );
    if (!clip) throw Error("Missing calibration clip");
    const pcm = audio(folder, clip);
    for (let j = 0; j < 32; j++) lesson.push(silence, target);
    for (let j = 0; j < pcm.length; j += 128) {
      const result = lesson.push(pcm.subarray(j, j + 128), target);
      if (!result) continue;
      if ("error" in result) throw Error(clip.path + ": " + result.error);
      return result.stiffness;
    }
    throw Error("No calibration result: " + clip.path);
  });
  return setup;
}

function trace(
  data: Float32Array,
  setup: Setup,
  padding: number,
  noise: boolean,
) {
  const listener = new Listener(rate, "solo", kernel, detectorTuning(setup));
  const frets = new LiveFrets(setup, rate, true);
  const fitter = new PickFit(rate, false);
  const stream = new Float32Array(padding + data.length);
  stream.set(data, padding);
  if (noise) {
    // Identical electrical hum and deterministic white noise at a fixed
    // input level. Quieter recordings see a lower signal-to-noise ratio.
    let seed = 17;
    for (let i = 0; i < stream.length; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      stream[i] +=
        0.00055 *
        (Math.sin((2 * Math.PI * 60 * i) / rate) + seed / 2 ** 31 - 1);
    }
  }
  const frames: Array<{ frame: number; note?: PlayedNote }> = [];
  for (let frame = 128; frame <= stream.length; frame += 128) {
    const raw = listener.push(stream.subarray(frame - 128, frame), 1);
    let fit: Fit | undefined;
    if (frame % 512 === 0)
      fit = fitter.push({ frame, audio: stream.subarray(frame - 512, frame) });
    if (raw) {
      const pick = frets.update(raw, frame);
      if (pick) fit = fitter.push(pick) ?? fit;
    }
    if (fit) frets.refine(fit);
    if (raw || fit) {
      const note = frets.current.notes[0];
      frames.push({
        frame: frame - padding,
        note: note ? { ...note } : undefined,
      });
    }
  }
  return frames;
}

function percentiles(xs: number[]) {
  xs.sort((a, b) => a - b);
  const q = (p: number) =>
    xs.length ? +xs[Math.floor(p * xs.length)].toFixed(3) : null;
  return { n: xs.length, p50: q(0.5), p95: q(0.95) };
}

function score(
  folder: string,
  clips: Clip[],
  setup: Setup,
  offset: number,
  noise: boolean,
) {
  let exactPitch = 0,
    exact = 0,
    confident = 0,
    confidentExact = 0;
  const firstCorrectMs: number[] = [],
    detectionDelayMs: number[] = [];
  const padding = 4096 + offset;
  for (const clip of clips) {
    const data = audio(folder, clip);
    const frames = trace(data, setup, padding, noise);
    const available = frames.filter((f) => f.frame <= clip.onset + 80 * 48);
    const note = available.at(-1)?.note;
    const match = (n: PlayedNote | undefined) =>
      n?.position?.best.string === clip.string &&
      n.position.best.fret === clip.fret;
    const first = available.find((f) => match(f.note));
    if (first) firstCorrectMs.push((first.frame - clip.onset) / 48);
    if (!note) continue;
    detectionDelayMs.push((note.start - padding - clip.onset) / 48);
    if (note.key === clip.midi) exactPitch++;
    if (match(note)) exact++;
    if (note.position?.confident) {
      confident++;
      if (match(note)) confidentExact++;
    }
  }
  return {
    frets: setup.frets,
    offset,
    noise,
    n: clips.length,
    exactPitch,
    exact,
    confident,
    confidentExact,
    firstCorrectMs: percentiles(firstCorrectMs),
    detectionDelayMs: percentiles(detectionDelayMs),
  };
}
const results = [];
for (const folder of [root, join(root, "techs")]) {
  const all: Clip[] = JSON.parse(
    readFileSync(join(folder, "manifest.json"), "utf8"),
  );
  for (const pickup of new Set(all.map((c) => c.pickup))) {
    const clips = all.filter((c) => c.pickup === pickup);
    const setup = setupFor(folder, clips);
    const test = clips.filter((c) => c.fret > 0);
    for (const [frets, offset, noise] of [
      [19, 0],
      [22, 0],
      [22, 128],
      [22, 257],
      [22, 0, true],
    ] as const) {
      results.push({
        pickup,
        ...score(folder, test, { ...setup, frets }, offset, noise ?? false),
      });
    }
  }
}
console.log(
  JSON.stringify(
    { node: process.version, rate, simd: !!kernel, checkpointMs: 80, results },
    null,
    2,
  ),
);

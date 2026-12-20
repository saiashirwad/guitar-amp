// Sweep the shipped MP3s across audio hop boundaries. Count every MIDI
// attack, release and visible string change, including the end of each beat.
import { execFileSync } from "node:child_process";
import { LiveFrets } from "../../src/midi/live-frets.ts";
import { Listener, type ListenMode } from "../../src/midi/listener.ts";
import { detectorTuning, fourths } from "../../src/midi/setup.ts";
import { Notes } from "../../src/midi/notes.ts";
import { PickFit } from "../../src/midi/pick-fit.ts";
import { compileCorrelator } from "../../src/midi/correlator.ts";
import stiffness from "../../src/fourths-strings.json" with { type: "json" };
import { arrangement } from "./fourths-phrases.ts";

const kernel = await compileCorrelator();
const setup = { ...fourths(), stiffness };
function run(
  mode: ListenMode,
  rate: number,
  source: Float32Array,
  pad: number,
) {
  const { shapes, beat } = arrangement[mode];
  const frames = Math.round(beat * rate);
  const signal = new Float32Array(pad + source.length + Math.round(0.3 * rate));
  signal.set(source, pad);
  const listener = new Listener(rate, mode, kernel, detectorTuning(setup));
  const live = new LiveFrets(setup, rate, mode === "solo");
  const fit = new PickFit(rate, mode === "poly");
  const expected = shapes.map((shape) =>
    shape.map(([s, f]) => setup.open[6 - s] + f),
  );
  let frame = 0,
    matched = 0,
    switches = 0,
    wrongStrings = 0,
    shown = 0;
  const prior = new Map<number, number>();
  const active = new Map<number, number>();
  const extra: { key: number; ms: number }[] = [];
  const midi = new Notes(([event, key]) => {
    const channel = event & 15;
    if ((event & 240) === 128) {
      if (active.get(channel) !== key) throw Error("Stray release");
      active.delete(channel);
    }
    if ((event & 240) !== 144) return;
    if (active.has(channel)) throw Error("Duplicate voice");
    active.set(channel, key);
    const offset = frame - pad,
      keys = expected[Math.floor(offset / frames)];
    const index = keys?.indexOf(key) ?? -1;
    if (index < 0) extra.push({ key, ms: Math.round((1000 * offset) / rate) });
    else {
      matched++;
      keys.splice(index, 1);
    }
  });
  function paint() {
    const display = live.display ?? live.current;
    for (const n of display.notes) {
      const pos = n.position?.best;
      if (!pos || prior.get(n.id) === pos.string) continue;
      const shape = shapes[Math.floor((n.start - pad) / frames)];
      if (prior.has(n.id)) switches++;
      else shown++;
      if (!shape?.some(([s, f]) => s === pos.string && f === pos.fret))
        wrongStrings++;
      prior.set(n.id, pos.string);
    }
  }
  for (frame = 128; frame <= signal.length; frame += 128) {
    const hits = listener.push(signal.subarray(frame - 128, frame), 1);
    let response =
      frame % 512 === 0
        ? fit.push({ frame, audio: signal.subarray(frame - 512, frame) })
        : undefined;
    if (hits) {
      midi.update(hits, "bend", 0);
      const pick = live.update(hits, frame);
      paint();
      if (pick) response = fit.push(pick) ?? response;
    }
    if (response && live.refine(response)) paint();
  }
  return {
    rate,
    mode,
    pad,
    matched,
    misses: expected.flat(),
    extra,
    shown,
    switches,
    wrongStrings,
    stuck: active.size + live.current.notes.length,
  };
}

const results = [];
for (const rate of [44100, 48000])
  for (const mode of ["solo", "poly"] as const) {
    const data = execFileSync(
      "ffmpeg",
      [
        "-v",
        "error",
        "-i",
        "public/riffs/fourths-" + mode + ".mp3",
        "-ar",
        String(rate),
        "-f",
        "f32le",
        "-",
      ],
      { maxBuffer: 3 << 20 },
    );
    const audio = new Float32Array(
      data.buffer,
      data.byteOffset,
      data.length / 4,
    );
    for (const pad of [0, 128, 256, 384])
      results.push(run(mode, rate, audio, pad));
  }
console.log(JSON.stringify(results, null, 2));

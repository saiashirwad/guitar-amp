// node scripts/transcription/dense-check.ts [.check/live-accuracy] > .check/dense-study/run.json
// Same EGFxSet proxy and calibration as fourths-check.ts. Isolated DI sums,
// sped up on strings 1 and 2, cannot model retuned tension or string coupling.
// Score emitted MIDI keys in bend mode, excluding pitch wheel movement.
import { fourthsTakes, lessonFor, rate, type Take } from "./fourths-takes.ts";
import { compileCorrelator } from "../../src/midi/correlator.ts";
import { Listener } from "../../src/midi/listener.ts";
import { LiveFrets } from "../../src/midi/live-frets.ts";
import { Notes } from "../../src/midi/notes.ts";
import { PickFit } from "../../src/midi/pick-fit.ts";
import type { Setup } from "../../src/midi/position.ts";
import { detectorTuning, fourths } from "../../src/midi/setup.ts";

const started = performance.now();
const root = process.argv[2] ?? ".check/live-accuracy";
const kernel = await compileCorrelator();
const ms = rate / 1000;
const setup = fourths();
const manifest = fourthsTakes(root);

// Relative frets, low to high. -1 skips a string. Each row begins on
// string six unless it has fewer than six slots, in which case align right.
const shapes = [
  [0, 2, 2, 0, -1, -1],
  [-1, 0, 2, 2, 1, -1],
  [1, 0, -1, 2, -1, 0],
  [2, 1, 0, 0],
  [0, 2, 2, 1, 0, -1],
  [0, 2, 2, 0, 0],
  [2, 0, 1, 2, 1],
  [0, 2, -1, 1, 0, 2],
  [0, 2, 2, 1, 0, 1],
  [0, 2, 2, 0, 0, 0],
  [0, 0, 2, 2, 1, 0],
  [2, 2, 1, 0, 0, 2],
];
const start = 4096,
  mute = start + 190 * ms,
  checkpoint = start + 150 * ms;
const frames = Math.ceil((mute + 500 * ms) / 128) * 128;
type Voice = { take: Take; onset: number };
function play(guitar: Setup, voices: Voice[], size: number, omitted?: number) {
  const audio = new Float32Array(frames);
  for (const { take, onset } of voices) {
    for (let i = onset - take.onset; i < mute; i++) {
      audio[i] +=
        (take.data[i - onset + take.onset] *
          Math.min(1, (mute - i) / (10 * ms)) *
          2) /
        (size + 1);
    }
  }
  if (!audio.every(Number.isFinite)) throw Error("Incomplete audio");
  const listener = new Listener(rate, "poly", kernel, detectorTuning(guitar));
  const live = new LiveFrets(guitar, rate);
  const fitter = new PickFit(rate, true);
  const sounding = new Map<number, number>();
  const placements = new Map<number, string>();
  let frame = 0,
    switches = 0;
  const ons: { key: number; sample: number }[] = [];
  const notes = new Notes(([status, key, velocity]) => {
    const ch = status & 15,
      op = status & 240;
    if (op === 144 && velocity > 0) {
      if (sounding.has(ch)) throw Error("Overlapping channel");
      sounding.set(ch, key);
      ons.push({ key, sample: frame - start });
    } else if (op === 128 || op === 144) {
      if (sounding.get(ch) !== key) throw Error("Unmatched note-off");
      sounding.delete(ch);
    }
  });
  let held: number[] = [];
  for (frame = 128; frame <= frames; frame += 128) {
    const raw = listener.push(audio.subarray(frame - 128, frame), 1);
    let fit =
      frame % 512 === 0
        ? fitter.push({ frame, audio: audio.subarray(frame - 512, frame) })
        : undefined;
    if (raw) {
      const input = raw.filter((p) => p.velocity > 0).slice(0, 8);
      notes.update(input, "bend", 0);
      const pick = live.update(input, frame);
      if (pick) fit = fitter.push(pick) ?? fit;
    }
    if (fit) live.refine(fit);
    if (frame < mute && (raw || fit))
      for (const n of (live.display ?? live.current).notes) {
        const p = n.position?.best;
        if (!p) continue;
        const pos = p.string + ":" + p.fret;
        if (placements.has(n.id) && placements.get(n.id) !== pos) switches++;
        placements.set(n.id, pos);
      }
    if (frame <= checkpoint && frame + 128 > checkpoint)
      held = [...sounding.values()];
  }
  // Consume each expected voice once. Early guesses, duplicate attacks and
  // events at or beyond mute are extras even if they have the right key.
  function score(events: typeof ons) {
    const remaining = voices.slice();
    const extras: number[] = [];
    for (const { key, sample } of events) {
      const i = remaining.findIndex(
        (v) =>
          v.take.key === key &&
          sample >= v.onset - start &&
          sample < mute - start,
      );
      if (i < 0) extras.push(key);
      else remaining.splice(i, 1);
    }
    return { miss: remaining.map((v) => v.take.key), extras };
  }
  const attack = score(ons);
  const hold = score(held.map((key) => ({ key, sample: checkpoint - start })));
  return {
    expected: voices.map((v) => [v.take.key, v.onset - start]),
    ons,
    held,
    attack,
    hold,
    postMute: ons.filter((e) => e.sample >= mute - start).length,
    leftOn: sounding.size,
    switches,
    omitted,
    falseOctave: ons.filter((e) => e.key === omitted).length,
  };
}

function collect() {
  const rows = [];
  for (const pickup of new Set(manifest.map((t) => t.pickup))) {
    const takes = manifest.filter((t) => t.pickup === pickup);
    const guitar = { ...setup, stiffness: lessonFor(takes) };
    for (const [index, shape] of shapes.entries())
      for (const transpose of [1, 5, 11]) {
        const chord = shape.flatMap((f, i) => {
          if (f < 0) return [];
          const take = takes.find(
            (t) => t.string === shape.length - i && t.fret === f + transpose,
          );
          if (!take) throw Error("Missing take");
          return [take];
        });
        for (const direction of ["down", "up"]) {
          const order = direction === "down" ? chord : chord.slice().reverse();
          const spacingMs = [3, 5, 8][index % 3];
          const voices = order.map((take, i) => ({
            take,
            onset: start + i * spacingMs * ms,
          }));
          const run = (group: string, selected: Voice[], omitted?: number) => ({
            group,
            pickup,
            shape,
            transpose,
            direction,
            spacingMs,
            ...play(guitar, selected, chord.length, omitted),
          });
          rows.push(run("dense", voices));
          for (const upper of chord.filter((t) =>
            chord.some((b) => b.key + 12 === t.key),
          )) {
            rows.push(
              run(
                "omit",
                voices.filter((v) => v.take !== upper),
                upper.key,
              ),
            );
          }
          const thin =
            index % 2
              ? [chord[0], chord.at(-1)]
              : [chord[0], chord[2], chord.at(-1)];
          rows.push(
            run(
              "thin",
              voices.filter((v) => thin.includes(v.take)),
            ),
          );
        }
      }
  }
  return rows;
}
const rows = collect();
type Row = (typeof rows)[number];
function summarize(set: Row[]) {
  const sum = (f: (r: Row) => number) => set.reduce((s, r) => s + f(r), 0);
  const expected = sum((r) => r.expected.length);
  function metric(k: "attack" | "hold") {
    const hits = expected - sum((r) => r[k].miss.length),
      extras = sum((r) => r[k].extras.length);
    return {
      hits,
      extras,
      exact: sum((r) => Number(!r[k].miss.length && !r[k].extras.length)),
      f1: (2 * hits) / (expected + hits + extras),
    };
  }
  return {
    cases: set.length,
    expected,
    attack: metric("attack"),
    hold: metric("hold"),
    postMute: sum((r) => r.postMute),
    leftOn: sum((r) => r.leftOn),
    switches: sum((r) => r.switches),
    falseOctave: sum((r) => r.falseOctave),
    falseOctaveCases: sum((r) => Number(r.falseOctave > 0)),
  };
}
const seconds = (performance.now() - started) / 1000;
const summary = Object.fromEntries(
  ["dense", "omit", "thin"].map((group) => [
    group,
    summarize(rows.filter((r) => r.group === group)),
  ]),
);
console.log(
  JSON.stringify(
    {
      rate,
      open: setup.open,
      muteSample: mute - start,
      heldSample: Math.floor(checkpoint / 128) * 128 - start,
      seconds,
      audioSeconds: (frames * rows.length) / rate,
      summary,
      denseBySize: Object.fromEntries(
        [4, 5, 6].map((n) => [
          n,
          summarize(
            rows.filter((r) => r.group === "dense" && r.expected.length === n),
          ),
        ]),
      ),
      rows,
    },
    null,
    2,
  ),
);

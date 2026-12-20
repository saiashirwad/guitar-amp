// After prepare.py, run node scripts/transcription/fourths-check.ts .check/live-accuracy
// Append --details to log calibrated note-on keys and times to stderr.
// Scores MIDI keys in bend mode. Pitch wheel messages are not evaluated.
// EGFxSet clean DI proxy, not a recording of a retuned guitar. Speeding up
// strings 2 and 1 raises pitch but cannot reproduce a change in tension.
// Chords sum isolated takes. No sympathetic vibration or player noise between
// notes. All timings are sample-clock delays, excluding I/O and worker queues.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compileCorrelator } from "../../src/midi/correlator.ts";
import { Listener, type ListenMode } from "../../src/midi/listener.ts";
import { LiveFrets } from "../../src/midi/live-frets.ts";
import { Notes } from "../../src/midi/notes.ts";
import { PickFit } from "../../src/midi/pick-fit.ts";
import type { Setup } from "../../src/midi/position.ts";
import { detectorTuning, fourths } from "../../src/midi/setup.ts";
import { StringLesson } from "../../src/midi/string-lesson.ts";

const root = process.argv[2] ?? ".check/live-accuracy";
const kernel = await compileCorrelator();
const rate = 48000,
  ms = rate / 1000;
const setup = fourths();
interface Clip {
  pickup: string;
  path: string;
  string: number;
  fret: number;
  midi: number;
  onset: number;
}
const manifest: Clip[] = JSON.parse(
  readFileSync(join(root, "manifest.json"), "utf8"),
);
if (
  manifest.length !== 240 ||
  new Set(manifest.map((c) => [c.pickup, c.string, c.fret].join(":"))).size !==
    240
)
  throw Error("Expected 240 distinct EGFxSet takes");
function load(c: Clip) {
  const raw = new Float32Array(
    Uint8Array.from(readFileSync(join(root, c.path))).buffer,
  );
  const shift = Number(c.string <= 2),
    speed = 2 ** (shift / 12);
  const data = new Float32Array(Math.floor((raw.length - 1) / speed));
  for (let i = 0; i < data.length; i++) {
    const t = i * speed,
      j = Math.floor(t);
    data[i] = 0.5 * (raw[j] + (raw[j + 1] - raw[j]) * (t - j));
  }
  const key = c.midi + shift;
  if (key !== setup.open[6 - c.string] + c.fret) throw Error(c.path);
  return { ...c, data, key, onset: Math.round(c.onset / speed) };
}
type Take = ReturnType<typeof load>;
function lessonFor(takes: Take[]) {
  const lesson = new StringLesson(rate);
  return setup.open.map((target, i) => {
    const take = takes.find((t) => t.string === 6 - i && t.fret === 0);
    if (!take) throw Error("Missing open string " + (6 - i));
    for (let i = 0; i < 32; i++) lesson.push(new Float32Array(128), target);
    for (let i = 0; i < take.data.length; i += 128) {
      const result = lesson.push(take.data.subarray(i, i + 128), target);
      if (!result) continue;
      if ("error" in result) throw Error(take.path + " " + result.error);
      return result.stiffness;
    }
    throw Error("Incomplete lesson " + take.path);
  });
}

function compare<T>(expected: T[], actual: T[]) {
  const remaining = actual.slice();
  let hits = 0;
  for (const x of expected) {
    const i = remaining.indexOf(x);
    if (i >= 0) {
      hits++;
      remaining.splice(i, 1);
    }
  }
  const miss = expected.length - hits,
    extra = remaining.length;
  return { hits, miss, extra, exact: Number(!miss && !extra) };
}
function stats() {
  const zero = { hits: 0, miss: 0, extra: 0, exact: 0 };
  return {
    checks: 0,
    expected: 0,
    midi: { ...zero },
    positions: { ...zero },
    attacks: { ...zero },
    leftOn: 0,
    attacksAfterMute: 0,
    unreleasedFrets: 0,
    delay: [] as number[],
    release: [] as number[],
  };
}
type Stats = ReturnType<typeof stats>;
function add(
  total: ReturnType<typeof compare>,
  score: ReturnType<typeof compare>,
) {
  total.hits += score.hits;
  total.miss += score.miss;
  total.extra += score.extra;
  total.exact += score.exact;
}
function summary(s: Stats) {
  function timing(a: number[]) {
    a.sort((a, b) => a - b);
    const q = (p: number) =>
      a.length ? Number((a[Math.floor(p * a.length)] / ms).toFixed(1)) : null;
    return { n: a.length, p50: q(0.5), p95: q(0.95) };
  }
  const { delay, release, ...counts } = s;
  return {
    ...counts,
    firstOnMs: timing(delay),
    lastOffAfterMuteMs: timing(release),
  };
}

// One group per picked note or chord. MIDI checkpoint is a snapshot, whereas
// attacks count every note-on, including duplicates and release artifacts.
function play(
  guitar: Setup,
  mode: ListenMode,
  groups: Take[][],
  intervalMs: number,
  score: Stats,
) {
  const listener = new Listener(rate, mode, kernel, detectorTuning(guitar));
  const live = new LiveFrets(guitar, rate, mode === "solo");
  const fitter = new PickFit(rate, mode === "poly");
  const strum = 5 * ms;
  const length = Math.min(190, intervalMs) * ms;
  const starts = groups.map((_, i) => 4096 + i * intervalMs * ms);
  const mute = starts.at(-1)! + length;
  const stream = new Float32Array(Math.ceil((mute + 500 * ms) / 128) * 128);
  groups.forEach((group, i) =>
    group.forEach((take, j) => {
      const onset = starts[i] + j * strum;
      const end = length - j * strum;
      for (let k = -take.onset; k < end; k++) {
        const fade = Math.min(1, (end - k) / (10 * ms));
        stream[onset + k] +=
          (take.data[k + take.onset] * fade * 2) / (group.length + 1);
      }
    }),
  );
  const snapshots: number[][] = [];
  const sounding = new Map<number, number>();
  const attacks: { key: number; frame: number }[] = [];
  let frame = 0,
    lastOff = 0;
  const notes = new Notes(([status, key]) => {
    const ch = status & 15;
    if ((status & 240) === 144) {
      if (sounding.has(ch)) throw Error("Overlapping note on MIDI channel");
      attacks.push({ key, frame });
      sounding.set(ch, key);
    }
    if ((status & 240) === 128) {
      if (sounding.get(ch) !== key) throw Error("Unmatched note-off");
      sounding.delete(ch);
      lastOff = frame;
    }
  });
  const checkpoint = (mode === "solo" ? 80 : 150) * ms;
  let next = 0;
  for (frame = 128; frame <= stream.length; frame += 128) {
    const raw = listener.push(stream.subarray(frame - 128, frame), 1);
    let fit =
      frame % 512 === 0
        ? fitter.push({ frame, audio: stream.subarray(frame - 512, frame) })
        : undefined;
    if (raw) {
      const input = raw
        .filter((p) => p.velocity > 0)
        .slice(0, mode === "solo" ? 1 : 8);
      notes.update(input, "bend", 0);
      const pick = live.update(input, frame);
      if (pick) fit = fitter.push(pick) ?? fit;
    }
    if (fit) live.refine(fit);
    if (next < groups.length && frame + 128 > starts[next] + checkpoint) {
      const group = groups[next++];
      snapshots.push([...sounding.values()]);
      score.checks++;
      score.expected += group.length;
      add(
        score.midi,
        compare(
          group.map((t) => t.key),
          [...sounding.values()],
        ),
      );
      add(
        score.positions,
        compare(
          group.map((t) => t.string + ":" + t.fret),
          live.current.notes.map(
            (n) => n.position?.best.string + ":" + n.position?.best.fret,
          ),
        ),
      );
    }
  }
  score.leftOn += sounding.size;
  score.unreleasedFrets += live.current.notes.length;
  if (lastOff && !sounding.size) score.release.push(lastOff - mute);
  groups.forEach((group, i) => {
    const events = attacks.filter(
      (e) => e.frame >= starts[i] && e.frame < (starts[i + 1] ?? mute),
    );
    const expected = group.map((t) => t.key);
    const after =
      i === groups.length - 1 ? attacks.filter((e) => e.frame >= mute) : [];
    const before = i === 0 ? attacks.filter((e) => e.frame < starts[0]) : [];
    const scored = compare(
      expected,
      events.map((e) => e.key),
    );
    score.attacksAfterMute += after.length;
    scored.extra += after.length + before.length;
    if (scored.extra) scored.exact = 0;
    add(score.attacks, scored);
    if (process.argv.includes("--details") && guitar.stiffness)
      console.error(
        JSON.stringify({
          pickup: group[0].pickup,
          mode,
          step: i,
          positions: group.map((t) => [t.string, t.fret]),
          expected,
          checkpoint: snapshots[i],
          noteOns: [...before, ...events, ...after].map((e) => [
            e.key,
            +((e.frame - starts[i]) / ms).toFixed(1),
          ]),
        }),
      );
    group.forEach((t, j) => {
      const first = events.find((e) => e.key === t.key);
      if (first) score.delay.push(first.frame - starts[i] - j * strum);
    });
  });
}

const results = [];
for (const pickup of new Set(manifest.map((c) => c.pickup))) {
  const takes = manifest.filter((c) => c.pickup === pickup).map(load);
  const get = (string: number, fret: number) => {
    const t = takes.find((c) => c.string === string && c.fret === fret);
    if (!t) throw Error("Missing take " + [pickup, string, fret]);
    return t;
  };
  const learned = { ...setup, stiffness: lessonFor(takes) };
  for (const guitar of [setup, learned]) {
    const isolated = stats(),
      melody = stats(),
      chords = stats();
    for (const t of takes.filter((t) => t.fret > 0))
      play(guitar, "solo", [[t]], 190, isolated);
    // Two passes per phrase, including same-pitch repicks.
    for (const line of [
      [
        [2, 0],
        [2, 2],
        [2, 4],
        [1, 0],
        [1, 2],
        [1, 2],
        [1, 0],
        [2, 4],
      ],
      [
        [6, 0],
        [6, 0],
        [6, 3],
        [5, 0],
        [5, 2],
        [4, 0],
        [4, 2],
        [3, 0],
      ],
    ])
      play(
        guitar,
        "solo",
        [...line, ...line].map(([s, f]) => [get(s, f)]),
        160,
        melody,
      );
    // Frets low to high, ending on string one. C-F, F, Dm, G, C,
    // Am, Em and a six-string F major, each swept in both directions.
    for (const shape of [
      [0, 0],
      [2, 0, 0],
      [2, 2, 0],
      [4, 2, 2],
      [5, 4, 2],
      [2, 2, 0, 4],
      [2, 4, 4, 2],
      [1, 3, 3, 2, 0, 0],
    ]) {
      const voices = shape.map((f, i) => get(shape.length - i, f));
      for (const grip of [voices, voices.slice().reverse()])
        play(guitar, "poly", [grip], 190, chords);
    }
    results.push({
      pickup,
      calibrated: !!guitar.stiffness,
      isolated: summary(isolated),
      melody: summary(melody),
      chords: summary(chords),
    });
  }
}
console.log(
  JSON.stringify(
    { rate, open: setup.open, mode: "bend", soloMs: 80, polyMs: 150, results },
    null,
    2,
  ),
);

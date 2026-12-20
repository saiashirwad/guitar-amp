// After prepare.py, run node scripts/transcription/fourths-check.ts .check/live-accuracy
// Append --details to log calibrated note-on keys and times to stderr.
// Scores MIDI keys in bend mode. Pitch wheel messages are not evaluated.
// EGFxSet clean DI proxy, not a recording of a retuned guitar. Speeding up
// strings 2 and 1 raises pitch but cannot reproduce a change in tension.
// Chords sum isolated takes. No sympathetic vibration or player noise between
// notes. All timings are sample-clock delays, excluding I/O and worker queues.
import { fourthsTakes, lessonFor, rate, type Take } from "./fourths-takes.ts";
import { compileCorrelator } from "../../src/midi/correlator.ts";
import { Listener, type ListenMode } from "../../src/midi/listener.ts";
import { LiveFrets } from "../../src/midi/live-frets.ts";
import { Notes } from "../../src/midi/notes.ts";
import { PickFit } from "../../src/midi/pick-fit.ts";
import type { Setup } from "../../src/midi/position.ts";
import { detectorTuning, fourths } from "../../src/midi/setup.ts";

const root = process.argv[2] ?? ".check/live-accuracy";
const kernel = await compileCorrelator();
const ms = rate / 1000;
const setup = fourths();
const manifest = fourthsTakes(root);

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
  const takes = manifest.filter((c) => c.pickup === pickup);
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

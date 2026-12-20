// After chords.py and triads.py, run from the repository root:
// node scripts/transcription/live-chords.ts .check/live-accuracy
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Listener } from "../../src/midi/listener.ts";
import { LiveFrets } from "../../src/midi/live-frets.ts";
import { detectorTuning, standard } from "../../src/midi/setup.ts";

interface Clip {
  path: string;
  onset: number;
  target: number[];
  positions: number[];
}

function compare<T>(target: T[], result: T[]) {
  const expected = new Set(target);
  const actual = new Set(result);
  const hits = [...actual].filter((x) => expected.has(x)).length;
  const miss = expected.size - hits;
  const extra = actual.size - hits;
  return { hits, miss, extra, exact: Number(!miss && !extra) };
}

function analyze(dir: string, clip: Clip) {
  const rate = 48000;
  const setup = standard();
  const listener = new Listener(rate, "poly", undefined, detectorTuning(setup));
  const live = new LiveFrets(setup, rate);
  // Match evaluate-chords.ts through the last full block. Keep pre-roll for
  // detector state but count movement only from the annotated onset.
  const data = new Float32Array(
    Uint8Array.from(readFileSync(join(dir, clip.path))).buffer,
  );
  const pad = 8192;
  const signal = new Float32Array(pad + data.length);
  signal.set(data, pad);
  let heldPairs = 0,
    switches = 0,
    switchesAfter100ms = 0,
    collisions = 0;
  let previous = new Map<number, number>();
  for (let frame = 128; frame <= signal.length; frame += 128) {
    const pitches = listener.push(signal.subarray(frame - 128, frame), 1);
    if (!pitches) continue;
    live.update(pitches, frame);
    if (frame <= pad + clip.onset) continue;
    const current = new Map<number, number>();
    for (const note of live.current.notes) {
      if (!note.position) continue;
      const string = note.position.best.string;
      current.set(note.id, string);
      if (previous.has(note.id)) {
        heldPairs++;
        if (previous.get(note.id) !== string) {
          switches++;
          if (frame - note.start >= rate / 10) switchesAfter100ms++;
        }
      }
    }
    if (new Set(current.values()).size !== current.size) collisions++;
    previous = current;
  }
  const { notes } = live.current;
  const pitches = notes.map((n) => Math.round(n.midi));
  const positions = notes.flatMap((n) =>
    n.position ? [`${n.position.best.string}:${n.position.best.fret}`] : [],
  );
  const expected = clip.positions.flatMap((fret, i) =>
    fret < 0 ? [] : [`${6 - i}:${fret}`],
  );
  const physical = compare(expected, positions);
  // Exact requires every note to be placed, including both voices of a unison.
  if (notes.length !== expected.length) physical.exact = 0;

  // Separate release probe. Feed silence only after scoring the checkpoint.
  const silence = new Float32Array(128);
  const end = signal.length - (signal.length % 128);
  for (let frame = end + 128; frame <= end + rate / 2; frame += 128) {
    const pitches = listener.push(silence, 1);
    if (pitches) live.update(pitches, frame);
  }
  return {
    path: clip.path,
    target: clip.target,
    pitches,
    expected,
    positions,
    pitch: compare(clip.target, pitches),
    physical,
    unplaced: notes.length - positions.length,
    heldPairs,
    switches,
    switchesAfter100ms,
    collisions,
    stuck: live.current.notes.length,
  };
}

function study(group: string, count: number) {
  const dir = join(process.argv[2] ?? ".check/live-accuracy", group);
  const manifest: Clip[] = JSON.parse(
    readFileSync(join(dir, "manifest.json"), "utf8"),
  );
  if (manifest.length !== count) throw Error(`Unexpected ${group} population`);
  const rows = manifest.map((clip) => analyze(dir, clip));
  const sum = (get: (row: (typeof rows)[number]) => number) =>
    rows.reduce((total, row) => total + get(row), 0);
  const tally = (metric: "pitch" | "physical") => ({
    hits: sum((r) => r[metric].hits),
    miss: sum((r) => r[metric].miss),
    extra: sum((r) => r[metric].extra),
    exact: sum((r) => r[metric].exact),
  });
  return {
    group,
    count,
    pitch: tally("pitch"),
    physical: tally("physical"),
    unplaced: sum((r) => r.unplaced),
    heldPairs: sum((r) => r.heldPairs),
    switches: sum((r) => r.switches),
    switchesAfter100ms: sum((r) => r.switchesAfter100ms),
    clipsWithSwitches: rows.filter((r) => r.switches).length,
    collisionFrames: sum((r) => r.collisions),
    notesAfter500msSilence: sum((r) => r.stuck),
    rows,
  };
}
console.log(
  JSON.stringify([study("chords", 56), study("triads", 69)], null, 2),
);

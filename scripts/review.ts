import { detectorTuning, standard } from "../src/midi/setup.ts";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Listener, type ListenMode } from "../src/midi/listener.ts";
import { compileCorrelator } from "../src/midi/correlator.ts";
import { Notes, label, type PitchMode } from "../src/midi/notes.ts";
import { gain, velocity, type Guitar } from "../src/midi/touch.ts";

type State = {
  guitar: Guitar;
  transpose: number;
  bendRange?: number;
  tracking: ListenMode | null;
  mode: PitchMode;
};
type Change = State & { ms: number };
type Log = {
  tab?: number[][];
  tabTruncated?: boolean;
  events: number[][];
  markers: number[];
  changes: Change[];
};
type Note = { ms: number; key: number; velocity: number; end: number };

export function inspect(events: number[][], duration: number) {
  const active = new Map<number, Note>(),
    notes: Note[] = [];
  for (const [ms, status, key, strength] of events) {
    const ch = status & 15,
      command = status & 240;
    if (command !== 128 && command !== 144) continue;
    const old = active.get(ch);
    if (old) old.end = ms;
    active.delete(ch);
    if (command === 144 && strength) {
      const note = { ms, key, velocity: strength, end: duration };
      notes.push(note);
      active.set(ch, note);
    }
  }
  const flags = [];
  for (const [i, note] of notes.entries()) {
    const prev = notes[i - 1],
      next = notes[i + 1];
    const length = note.end - note.ms;
    const jump =
      prev &&
      next &&
      Math.abs(prev.key - next.key) <= 1 &&
      Math.abs(Math.abs(prev.key - note.key) - 12) <= 1 &&
      next.ms - prev.end < 140 &&
      prev.end <= note.ms;
    if (length < 40 || jump)
      flags.push({
        ms: note.ms,
        note: label(note.key),
        length,
        reason: jump ? "octave return" : "short note",
      });
  }
  return { count: notes.length, flags, notes };
}

export function replay(
  samples: Float32Array,
  rate: number,
  initial: State,
  changes: Change[],
  kernel?: WebAssembly.Module,
  threshold?: number,
) {
  const events: number[][] = [];
  let ms = 0,
    index = 0,
    state = initial;
  const notes = new Notes((bytes) => {
    if ((bytes[0] & 240) !== 224) events.push([ms, ...bytes]);
  });
  const create = (s: State) =>
    s.tracking
      ? new Listener(
          rate,
          s.tracking,
          kernel,
          detectorTuning(s.guitar.setup ?? standard()),
        )
      : undefined;
  let listener = create(state);
  for (let i = 0; i < samples.length; i += 128) {
    ms = Math.round((i * 1000) / rate);
    while (index < changes.length && changes[index].ms <= ms) {
      const next = changes[index++];
      const tuningChanged =
        JSON.stringify(next.guitar.setup ?? standard()) !==
        JSON.stringify(state.guitar.setup ?? standard());
      if (
        tuningChanged ||
        next.tracking !== state.tracking ||
        next.mode !== state.mode ||
        next.bendRange !== state.bendRange ||
        next.transpose !== state.transpose
      )
        notes.stop();
      if (tuningChanged || next.tracking !== state.tracking)
        listener = create(next);
      state = next;
    }
    if (!listener) continue;
    const g = state.guitar;
    const pitches = listener.push(samples.subarray(i, i + 128), gain(g));
    if (!pitches) continue;
    ms = Math.round(((i + 128) * 1000) / rate);
    notes.update(
      pitches
        .filter((p) => p.velocity > (threshold ?? g.threshold) * 0.0035)
        .map((p) => ({ ...p, velocity: velocity(p.velocity, g.sensitivity) })),
      state.mode,
      state.transpose,
      state.bendRange,
    );
  }
  return events;
}

if (import.meta.main) {
  const root = join(
    process.env.SESSION_DIR || join(homedir(), ".local/share/guitar-amp"),
    "sessions",
  );
  const kernel = await compileCorrelator();
  const [target, override] = process.argv.slice(2);
  const threshold = override === undefined ? undefined : Number(override);
  if (threshold !== undefined && !(threshold >= 0 && threshold <= 100))
    throw Error("Use a threshold from 0 to 100.");
  const ids = existsSync(root)
    ? readdirSync(root).filter(
        (id) => !target || target === "all" || target === id,
      )
    : [];
  if (!ids.length) console.log("No matching sessions.");
  for (const id of ids) {
    const file = (name: string) => join(root, id, name);
    if (!existsSync(file("meta.json"))) continue;
    const meta = JSON.parse(readFileSync(file("meta.json"), "utf8"));
    const log: Log = meta.finishedAt
      ? JSON.parse(readFileSync(file("finish.json"), "utf8"))
      : { events: [], changes: [], markers: [] };
    const raw = readFileSync(file("input.f32"));
    const samples = new Float32Array(
      raw.buffer,
      raw.byteOffset,
      meta.bytes / 4,
    );
    const duration = Math.round((samples.length * 1000) / meta.sampleRate);
    const report = (events: number[][]) => {
      const { count, flags, notes } = inspect(events, duration);
      return { count, flags, ...(target === id ? { notes } : {}) };
    };
    console.log(
      JSON.stringify({
        id,
        created: meta.createdAt,
        recordedRevision: meta.revision ?? "unknown",
        guitar: meta.guitar.name,
        durationMs: duration,
        markers: log.markers,
        ...(target === id && log.tab
          ? {
              tab: log.tab,
              tabTruncated: log.tabTruncated,
              setup: meta.guitar.setup,
              setupChanges: log.changes.map((c) => ({
                ms: c.ms,
                setup: c.guitar.setup,
              })),
            }
          : {}),
        threshold,
        recorded: meta.finishedAt ? report(log.events) : null,
        replay: report(
          replay(
            samples,
            meta.sampleRate,
            meta,
            log.changes,
            kernel,
            threshold,
          ),
        ),
      }),
    );
  }
}

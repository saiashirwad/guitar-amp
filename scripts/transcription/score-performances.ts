// Run from the repository root after performances.py. Labels never enter the
// tracker. GuitarSet note_midi keys are rounded and assume standard tuning.
import { readFileSync, writeFileSync } from "node:fs";
import { LiveFrets } from "../../src/midi/live-frets.ts";
import { Listener } from "../../src/midi/listener.ts";
import { Notes } from "../../src/midi/notes.ts";
import { standard, detectorTuning } from "../../src/midi/setup.ts";
import { compileCorrelator } from "../../src/midi/correlator.ts";

type Note = {
  key: number;
  string: number;
  fret: number;
  start: number;
  end: number;
};
type Performance = {
  id: string;
  path: string;
  mode: "comp" | "solo";
  notes: Note[];
  duration: number;
};
const rate = 48000;
const kernel = await compileCorrelator();
const folder = ".check/performances";
const manifest = process.argv.includes("--validation")
  ? "validation.json"
  : "manifest.json";
const takes: Performance[] = JSON.parse(
  readFileSync(folder + "/" + manifest, "utf8"),
);
function score(clip: Performance) {
  const pcm = new Float32Array(Uint8Array.from(readFileSync(clip.path)).buffer);
  const setup = standard(),
    mode = clip.mode === "solo" ? "solo" : "poly";
  const tracker = new Listener(rate, mode, kernel, detectorTuning(setup));
  const live = new LiveFrets(setup, rate, mode === "solo");
  const pad = 8192;
  const audio = new Float32Array(pad + pcm.length + rate / 2);
  audio.set(pcm, pad);
  let frame = 0;
  const attacks: { key: number; start: number }[] = [];
  const midi = new Notes(([status, key]) => {
    if ((status & 240) === 144)
      attacks.push({ key, start: (frame - pad) / rate });
  });
  const held = new Map<number, Note>();
  const transcript: Note[] = [];
  // A local, time-aligned inspection aid. Ignore reordering by strength.
  const audit = process.argv.includes("--events");
  const tab: string[] = [];
  function track(label: string, values: { string: number; fret: number }[]) {
    const row = Array(6).fill(" ·");
    for (const n of values)
      if (n.string) row[n.string - 1] = String(n.fret).padStart(2);
    return label + " " + row.join(" ");
  }
  let previous = "";
  let switches = 0,
    lateSwitches = 0,
    collisions = 0,
    unplaced = 0;
  let frames = 0,
    target = 0,
    actual = 0,
    hits = 0,
    physical = 0;
  let index = 0,
    expected: Note[] = [];
  for (frame = 128; frame <= audio.length; frame += 128) {
    const pitches = tracker.push(audio.subarray(frame - 128, frame), 1);
    const now = (frame - pad) / rate;
    if (pitches) {
      midi.update(pitches, "bend", 0);
      live.update(pitches, frame);
      const strings = new Set<number>();
      const active = new Set<number>();
      for (const n of live.current.notes) {
        const pos = n.position?.best;
        active.add(n.id);
        let note = held.get(n.id);
        if (!note) {
          note = { start: now, end: now, key: n.key, string: 0, fret: -1 };
          held.set(n.id, note);
          transcript.push(note);
        }
        note.end = now;
        if (!pos) {
          unplaced++;
          continue;
        }
        if (strings.has(pos.string)) collisions++;
        strings.add(pos.string);
        if (note.string && note.string !== pos.string) {
          switches++;
          if (now - note.start >= 0.1) lateSwitches++;
        }
        Object.assign(note, pos);
      }
      for (const id of held.keys()) if (!active.has(id)) held.delete(id);
    }
    // A fixed delay per mode is applied to every clip, including rests.
    // Count simultaneous unisons separately, and penalize extra notes.
    if (frame % 512) continue;
    const t = now - (mode === "solo" ? 0.02 : 0.06);
    if (t < 0 || t >= clip.duration) continue;
    while (index < clip.notes.length && clip.notes[index].start <= t)
      expected.push(clip.notes[index++]);
    expected = expected.filter((n) => n.end > t);
    if (audit) {
      const row =
        track("ref", expected) +
        "   " +
        track(
          "est",
          live.current.notes.flatMap((n) =>
            n.position ? [n.position.best] : [],
          ),
        );
      if (row !== previous) tab.push(t.toFixed(3).padStart(7) + "   " + row);
      previous = row;
    }
    frames++;
    target += expected.length;
    const keys = expected.map((n) => n.key);
    for (const n of live.current.notes) {
      actual++;
      const i = keys.indexOf(Math.round(n.midi));
      if (i >= 0) {
        hits++;
        keys.splice(i, 1);
      }
      if (
        expected.some(
          (x) =>
            x.string === n.position?.best.string &&
            x.fret === n.position.best.fret,
        )
      )
        physical++;
    }
  }
  const unused = new Set(clip.notes);
  let matched = 0;
  for (const a of attacks) {
    const best = [...unused]
      .filter(
        (n) =>
          n.key === a.key &&
          a.start >= n.start - 0.05 &&
          a.start <= n.start + 0.12,
      )
      .sort(
        (x, y) => Math.abs(a.start - x.start) - Math.abs(a.start - y.start),
      )[0];
    if (best) {
      matched++;
      unused.delete(best);
    }
  }
  if (audit) {
    writeFileSync(
      folder + "/" + clip.id + ".txt",
      "seconds       e  B  G  D  A  E        e  B  G  D  A  E\n" +
        tab.join("\n") +
        "\n",
    );
    writeFileSync(
      folder + "/" + clip.id + ".json",
      JSON.stringify({ attacks, transcript }, null, 2),
    );
  }
  return {
    id: clip.id,
    mode,
    seconds: clip.duration,
    labels: clip.notes.length,
    attacks: attacks.length,
    matched,
    frames,
    target,
    actual,
    hits,
    physical,
    voices: transcript.length,
    switches,
    lateSwitches,
    collisions,
    unplaced,
    stuck: live.current.notes.length,
  };
}
const rows = takes.map(score);
const totals = ["solo", "poly"].map((mode) => {
  const selected = rows.filter((r) => r.mode === mode);
  const sum = (name: Exclude<keyof (typeof rows)[number], "id" | "mode">) =>
    selected.reduce((s, r) => s + r[name], 0);
  const f1 = (hit: number, count: number) => +((2 * hit) / count).toFixed(4);
  return {
    mode,
    clips: selected.length,
    seconds: +sum("seconds").toFixed(1),
    labels: sum("labels"),
    attacks: sum("attacks"),
    matched: sum("matched"),
    attackF1: f1(sum("matched"), sum("labels") + sum("attacks")),
    pitchF1: f1(sum("hits"), sum("target") + sum("actual")),
    positionF1: f1(sum("physical"), sum("target") + sum("actual")),
    voices: sum("voices"),
    switches: sum("switches"),
    lateSwitches: sum("lateSwitches"),
    collisions: sum("collisions"),
    unplaced: sum("unplaced"),
    stuck: sum("stuck"),
  };
});
console.log(JSON.stringify({ rate, simd: !!kernel, totals, rows }, null, 2));

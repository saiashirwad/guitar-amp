// Stream the original study clips through the live detector and transcription
// worker protocol. Run from the same scratch folder as score.py.
import { readFileSync } from "node:fs";
import { Listener } from "../../src/midi/listener.ts";
import { Transcriber, type PlayedNote } from "../../src/midi/transcription.ts";
import { detectorTuning, standard } from "../../src/midi/setup.ts";
type Clip = {
  pickup: string;
  path: string;
  midi?: number;
  target?: number[];
  positions?: number[];
};
function analyze(data: Float32Array) {
  const setup = standard(),
    listener = new Listener(48000, "poly", undefined, detectorTuning(setup));
  const transcriber = new Transcriber({
    rate: 48000,
    setup,
    poly: true,
    threshold: 0,
  });
  const signal = new Float32Array(data.length + 8192);
  signal.set(data, 8192);
  let notes: PlayedNote[] = [],
    played: number[] = [];
  const extra = new Set<number>();
  for (let frame = 128; frame <= signal.length; frame += 128) {
    const pitches = listener.push(signal.subarray(frame - 128, frame), 1);
    if (frame % 512 === 0) {
      const update = transcriber.push({
        frame,
        audio: signal.subarray(frame - 512, frame),
      });
      if (update) {
        notes = update.notes;
        for (const n of notes) if (n.inferred) extra.add(n.key);
      }
    }
    if (pitches) {
      played = pitches.map((p) => Math.round(p.midi));
      transcriber.push({ frame, pitches });
    }
  }
  return { played, notes, extra };
}
function tally(rows: { target: Set<number>; result: number[] }[]) {
  let hits = 0,
    extra = 0,
    miss = 0,
    exact = 0;
  for (const { target, result } of rows) {
    const pitches = [...new Set(result)];
    const correct = pitches.filter((p) => target.has(p)).length;
    hits += correct;
    extra += pitches.length - correct;
    miss += target.size - correct;
    if (correct === pitches.length && correct === target.size) exact++;
  }
  return { hits, miss, extra, exact };
}
const output = [];
for (const group of [".", "techs", "chords", "triads"]) {
  const manifest: Clip[] = JSON.parse(
    readFileSync(group + "/manifest.json", "utf8"),
  );
  const rows = manifest.map((item) => {
    const audio = new Float32Array(
      Uint8Array.from(readFileSync(group + "/" + item.path)).buffer,
    );
    const { played, notes, extra } = analyze(audio);
    const target = new Set(item.target ?? [item.midi!]);
    return { target, played, notes, extra, positions: item.positions };
  });
  const single = group === "." || group === "techs";
  output.push({
    group,
    n: rows.length,
    synth: tally(rows.map((r) => ({ target: r.target, result: r.played }))),
    tab: tally(
      rows.map((r) => ({
        target: r.target,
        result: r.notes.map((n) => Math.round(n.midi)),
      })),
    ),
    falseInferredAtAnyTime: rows.filter((r) =>
      [...r.extra].some((k) => !r.target.has(k)),
    ).length,
    exactTab: single
      ? undefined
      : rows.filter(
          (r) =>
            r.notes.length === r.positions!.filter((f) => f !== -1).length &&
            r.notes.every(
              (n) =>
                n.position &&
                r.positions![6 - n.position.best.string] ===
                  n.position.best.fret,
            ),
        ).length,
  });
}
console.log(JSON.stringify(output, null, 2));

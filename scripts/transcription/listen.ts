// Score raw listener emissions, before user velocity thresholds or MIDI synthesis.
import { readFileSync } from "node:fs";
import { compileCorrelator } from "../../src/midi/correlator.ts";
import { Listener } from "../../src/midi/listener.ts";

const kernel = await compileCorrelator();
if (!kernel) throw Error("Wasm SIMD required to reproduce this run");
const manifest: {
  path: string;
  onset: number;
  midi?: number;
  checkpoints?: number[];
}[] = JSON.parse(readFileSync("manifest.json", "utf8"));
for (const note of manifest) {
  const data = new Float32Array(
    Uint8Array.from(readFileSync(note.path)).buffer,
  );
  const modes =
    note.midi === undefined ? (["poly"] as const) : (["solo", "poly"] as const);
  for (const mode of modes) {
    const listener = new Listener(48000, mode, kernel);
    let frame = 0;
    let pitches: number[] = [];
    let first: number[] | undefined;
    let firstCorrectMs: number | undefined;
    for (const ms of note.checkpoints ?? [40, 80, 160, 240]) {
      while (frame + 128 <= note.onset + ms * 48) {
        const output = listener.push(data.subarray(frame, frame + 128), 1);
        frame += 128;
        if (!output) continue;
        pitches = output.map((p) => Math.round(p.midi));
        if (pitches.length) first ??= pitches;
        if (pitches.length === 1 && pitches[0] === note.midi)
          firstCorrectMs ??= (frame - note.onset) / 48;
      }
      console.log(
        JSON.stringify({
          path: note.path,
          mode,
          ms,
          pitches,
          first,
          firstCorrectMs,
        }),
      );
    }
  }
}

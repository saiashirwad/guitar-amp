import { readFileSync } from "node:fs";
import { ChordModel } from "../../src/midi/chord.ts";
const model = new ChordModel(48000, 40, 88);
for (const group of [".", "techs", "chords", "triads"]) {
  const manifest = JSON.parse(readFileSync(group + "/manifest.json", "utf8"));
  for (const label of new Set(
    manifest.map((x: { pickup: string }) => x.pickup),
  )) {
    const rows = manifest
      .filter((x: { pickup: string }) => x.pickup === label)
      .map((item: { path: string; target?: number[]; midi: number }) => {
        const audio = new Float32Array(
          Uint8Array.from(readFileSync(group + "/" + item.path)).buffer,
        );
        const result = model.predict(audio.subarray(-model.frame));
        return { target: new Set(item.target ?? [item.midi]), result };
      });
    for (const threshold of [0.5, 0.75, 0.9]) {
      let hits = 0,
        extra = 0,
        miss = 0,
        exact = 0;
      for (const { target, result } of rows) {
        const picks = result
          .filter((e: { score: number }) => e.score >= threshold)
          .map((e: { midi: number }) => e.midi);
        const correct = picks.filter((p: number) => target.has(p)).length;
        hits += correct;
        extra += picks.length - correct;
        miss += target.size - correct;
        if (correct === picks.length && correct === target.size) exact++;
      }
      console.log(
        JSON.stringify({
          group,
          label,
          threshold,
          count: rows.length,
          exact,
          hits,
          extra,
          miss,
        }),
      );
    }
  }
}

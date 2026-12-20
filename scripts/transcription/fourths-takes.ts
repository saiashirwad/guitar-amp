// EGFxSet DI. Preserve each recording's physical label and resample
// only the two treble strings. Both replay studies use this same lesson.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fourths } from "../../src/midi/setup.ts";
import { StringLesson } from "../../src/midi/string-lesson.ts";
export const rate = 48000;
const setup = fourths();
interface Clip {
  pickup: string;
  path: string;
  string: number;
  fret: number;
  midi: number;
  onset: number;
}
export function fourthsTakes(root: string) {
  const manifest: Clip[] = JSON.parse(
    readFileSync(join(root, "manifest.json"), "utf8"),
  );
  if (
    manifest.length !== 240 ||
    new Set(manifest.map((c) => [c.pickup, c.string, c.fret].join(":")))
      .size !== 240
  )
    throw Error("Expected 240 distinct EGFxSet takes");
  return manifest.map((c) => load(root, c));
}
function load(root: string, c: Clip) {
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
export type Take = ReturnType<typeof load>;
export function lessonFor(takes: Take[]) {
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

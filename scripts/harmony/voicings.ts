import { tuning } from "../ear/route.ts";

export type Anchor = "top" | "bass";
export interface Chord {
  name: string;
  frets: number[];
  notes: number[];
  quality: string;
  bass: number;
  top: number;
  cost: number;
}
const names = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
export const strings = tuning.toReversed();

// Root-position spellings. The fifth is optional in ninth chords.
export const qualities: Record<string, number[]> = {
  "": [0, 4, 7],
  m: [0, 3, 7],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  "7": [0, 4, 7, 10],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  "6": [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  add9: [0, 2, 4, 7],
  madd9: [0, 2, 3, 7],
  maj9: [0, 2, 4, 7, 11],
  m9: [0, 2, 3, 7, 10],
  "9": [0, 2, 4, 7, 10],
  "7sus4": [0, 5, 7, 10],
  "m7♭5": [0, 3, 6, 10],
  dim7: [0, 3, 6, 9],
  aug: [0, 4, 8],
  "maj7♯11": [0, 4, 6, 7, 11],
  "7♭9": [0, 1, 4, 7, 10],
};

const mask = (pitches: number[]) =>
  pitches.reduce((n, k) => n | (1 << (k % 12)), 0);
const spelling = new Map<number, string>();
for (const [name, steps] of Object.entries(qualities)) {
  spelling.set(mask(steps), name);
  if (steps.length === 5)
    spelling.set(mask(steps.filter((n) => n !== 7)), name);
}

export const range = { top: [55, 76], bass: [40, 55] } as const;
// Choose the nearest octave with a useful range of standard-tuning grips.
export function register(key: number, mode: Anchor) {
  const [low, high] = range[mode];
  const k = Math.round(key);
  if (k < low) return k + 12 * Math.ceil((low - k) / 12);
  if (k > high) return k - 12 * Math.ceil((k - high) / 12);
  return k;
}

const cache = new Map<string, Chord[]>();
export function voicings(key: number, mode: Anchor): Chord[] {
  const pitch = register(key, mode);
  const id = mode + pitch;
  const saved = cache.get(id);
  if (saved) return saved;
  const best = new Map<string, Chord>();
  const frets = [-1, -1, -1, -1, -1, -1],
    notes: number[] = [];
  function visit(
    index: number,
    lo: number,
    hi: number,
    fingers: number,
    gap: boolean,
  ) {
    if (notes.length >= 3) {
      const top = notes.at(-1)!,
        bass = notes[0];
      const quality = spelling.get(mask(notes.map((n) => n - bass)));
      if (quality !== undefined && (mode === "bass" || top === pitch)) {
        const name = names[bass % 12] + quality;
        const cost =
          0.28 * hi +
          0.65 * (hi - lo) +
          Number(gap) * 2.2 +
          Math.abs(notes.length - 4) * 0.7 +
          Math.abs(top - bass - 19) * 0.12 +
          (notes[1] - bass < 4 ? 2 : 0);
        if (cost < (best.get(name)?.cost ?? Infinity)) {
          best.set(name, {
            name,
            quality,
            notes: [...notes],
            frets: [...frets],
            bass,
            top,
            cost,
          });
        }
      }
    }
    if (
      index >= 6 ||
      notes.length >= 5 ||
      (notes.at(-1) === pitch && mode === "top")
    )
      return;
    // A skip just above the bass allows common fingerstyle shell voicings.
    if (notes.length === 1 && !gap) visit(index + 1, lo, hi, fingers, true);
    const open = strings[index];
    for (let fret = 0; fret <= 15; fret++) {
      const n = open + fret;
      if (mode === "top" && n > pitch) break;
      if (notes.length === 0 && mode === "bass" && n !== pitch) continue;
      if (notes.length && n <= notes.at(-1)!) continue;
      if (notes.length === 1 && n - notes[0] < 3) continue;
      const min = fret && (!lo || fret < lo) ? fret : lo;
      const max = Math.max(hi, fret);
      if ((fingers === 4 && fret > 0) || max - min > 3) continue;
      // Avoid wide extensions between adjacent low frets.
      if (min <= 3 && max - min > 2) continue;
      frets[index] = fret;
      notes.push(n);
      visit(index + 1, min, max, fingers + Number(fret > 0), gap);
      notes.pop();
      frets[index] = -1;
    }
  }
  for (let i = 0; i <= 2; i++) visit(i, 0, 0, 0, false);
  const result = [...best.values()].sort((a, b) => a.cost - b.cost);
  cache.set(id, result);
  return result;
}

export type Shape = [string: number, fret: number][];
const line: Shape[number][] = [
  [6, 0],
  [5, 0],
  [4, 0],
  [3, 0],
  [2, 0],
  [1, 0],
  [1, 2],
  [1, 4],
  [1, 7],
  [1, 4],
  [1, 2],
  [1, 0],
  [2, 4],
  [2, 2],
  [2, 0],
  [3, 2],
];
const chords = [
  [2, 0, 0],
  [2, 2, 0],
  [4, 2, 2],
  [5, 4, 2],
  [4, 2, 2],
  [0, 0, 0],
];
export const arrangement: {
  solo: { beat: number; shapes: Shape[] };
  poly: { beat: number; shapes: Shape[] };
} = {
  solo: { beat: 0.48, shapes: line.map((note) => [note]) },
  poly: {
    beat: 1.44,
    shapes: chords.map((frets) => frets.map((f, i) => [3 - i, f])),
  },
};

export const tuning = [64, 59, 55, 50, 45, 40];
export interface Stop {
  string: number;
  fret: number;
  key: number;
}
export function positions(key: number): Stop[] {
  return tuning.flatMap((open, string) =>
    key >= open && key <= open + 22 ? [{ string, fret: key - open, key }] : [],
  );
}
// Minimise lateral hand movement across the entire line. Only pitch-neutral
// alternatives are allowed. The starting fret is a preference, not a capo.
export function path(keys: number[], hand: number) {
  let routes: { stop: Stop; previous: number; cost: number }[][] = [];
  for (const key of keys) {
    const choices = positions(key);
    if (!choices.length) throw Error("Phrase outside guitar range");
    const last = routes.at(-1);
    routes.push(
      choices.map((stop) => {
        const distance = Math.abs(hand - stop.fret);
        const weight =
          stop.fret === 0
            ? hand > 4
              ? 4
              : 0
            : Math.max(0, distance - 1.5) * 0.74 + distance * 0.11;
        let cost = Infinity,
          previous = -1;
        last?.forEach(({ stop: from, cost: base }, j) => {
          const stretch =
            from.fret && stop.fret ? Math.abs(from.fret - stop.fret) : 0;
          const skip = Math.abs(from.string - stop.string);
          const trial =
            base +
            stretch * 0.33 +
            1.55 * Math.max(0, stretch - 3) +
            skip * 0.61 +
            1.1 * Math.max(0, skip - 1);
          if (trial < cost) {
            cost = trial;
            previous = j;
          }
        });
        return { stop, previous, cost: last ? cost + weight : weight * 2 };
      }),
    );
  }
  const end = routes.at(-1);
  if (!end) return [];
  let i = end.reduce(
    (best, item, j) => (item.cost < end[best].cost ? j : best),
    0,
  );
  return routes
    .reverse()
    .map((row) => {
      const { stop, previous } = row[i];
      i = previous;
      return stop;
    })
    .reverse();
}
export function octaves(keys: number[]) {
  return [-3, -2, -1, 0, 1, 2, 3].filter((o) =>
    keys.every((k) => positions(k + 12 * o).length > 0),
  );
}

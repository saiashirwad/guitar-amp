import {
  estimatePosition,
  type Estimate,
  type Position,
  type Setup,
} from "./position.ts";

export interface FingerInput {
  key: number;
  previous?: Position;
  stiffness?: number;
  settled?: boolean;
}
// Retain a few complete assignments. Greedy "lowest fret" collides on common
// inversions, and the cheapest first string can strand a lower note.
export function fingering(
  setup: Setup,
  notes: FingerInput[],
  hand?: Position,
): Array<Estimate | null> {
  const options = notes.map((n) =>
    estimatePosition(setup, n.key, n.stiffness, n.previous ?? hand),
  );
  if (notes.length < 2) return options;
  type State = {
    used: number;
    low: number;
    high: number;
    cost: number;
    choices: (Position | null)[];
  };
  let beam: State[] = [
    { used: 0, low: Infinity, high: 0, cost: 0, choices: [] },
  ];
  for (const [i, opt] of options.entries()) {
    const next: State[] = [];
    for (const state of beam) {
      // Leave a gap when a pitch cannot be mapped, e.g. a capo above the note.
      next.push({
        ...state,
        choices: [...state.choices, null],
        cost: state.cost + 50,
      });
      if (!opt) continue;
      for (const p of [opt.best, ...opt.alternatives]) {
        const bit = 1 << p.string;
        if (state.used & bit) continue;
        const low = p.fret ? Math.min(state.low, p.fret) : state.low;
        const high = Math.max(state.high, p.fret);
        const span = Math.max(0, high - low - 4);
        const held = notes[i].previous;
        let cost =
          0.18 * p.fret +
          0.85 * span +
          (held && held.string !== p.string
            ? notes[i].settled
              ? 0.65
              : 0.32
            : 0);
        if (hand?.fret && p.fret) cost += 0.045 * Math.abs(hand.fret - p.fret);
        if (opt.confident && opt.best !== p) cost += 6;
        for (let j = 0; j < i; j++) {
          const prior = state.choices[j];
          if (
            prior &&
            (prior.string - p.string) * (notes[j].key - notes[i].key) > 0
          )
            cost += 0.8;
        }
        next.push({
          used: state.used | bit,
          low,
          high,
          cost: state.cost + cost,
          choices: [...state.choices, p],
        });
      }
    }
    beam = next.sort((a, b) => a.cost - b.cost).slice(0, 32);
  }
  return beam[0].choices.map((best, i) => {
    const opt = options[i];
    if (!opt || !best) return null;
    const taken = beam[0].used;
    return {
      best,
      confident: opt.confident && best === opt.best,
      alternatives: [opt.best, ...opt.alternatives].filter(
        (p) => !(taken & (1 << p.string)),
      ),
    };
  });
}

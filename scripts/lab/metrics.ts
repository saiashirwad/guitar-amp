import type { Trace } from "./analysis.ts";

export function score(trace: Trace, truth: Trace, rate: number) {
  let expected = 0,
    found = 0,
    hits = 0;
  const errors: number[] = [],
    delays: number[] = [];
  for (const [i, frame] of trace.frames.entries()) {
    const ref = truth.frames[Math.floor((i * trace.hop) / truth.hop)] ?? [];
    expected += ref.length;
    found += frame.length;
    const used = new Set<number>();
    for (const n of ref) {
      let best = 0.500001,
        match = -1;
      for (const [j, m] of frame.entries()) {
        if (used.has(j)) continue;
        const distance = Math.abs(n.midi - m.midi);
        if (distance < best) {
          match = j;
          best = distance;
        }
      }
      if (match >= 0) {
        hits++;
        used.add(match);
        errors.push(best * 100);
      }
    }
  }
  // Include same-note repicks only when the tracker explicitly flagged them.
  let attacks = 0;
  for (const [i, frame] of truth.frames.entries())
    for (const note of frame) {
      if (!note.attack) continue;
      attacks++;
      const sample = note.onsetSample ?? i * truth.hop;
      for (
        let k = Math.ceil(sample / trace.hop);
        k < trace.frames.length && k * trace.hop - sample < rate * 0.18;
        k++
      ) {
        const near = (n: { midi: number }) =>
          Math.abs(n.midi - note.midi) <= 0.5;
        if (
          trace.frames[k].some(
            (n) => near(n) && (n.attack || !trace.frames[k - 1]?.some(near)),
          )
        ) {
          delays.push(((k * trace.hop - sample) * 1000) / rate);
          break;
        }
      }
    }
  const median = (xs: number[]) => {
    const sorted = xs.sort((a, b) => a - b);
    const mid = Math.floor(xs.length / 2);
    return xs.length
      ? (sorted[mid] + sorted[Math.floor((xs.length - 1) / 2)]) / 2
      : null;
  };
  return {
    precision: hits / Math.max(1, found),
    recall: hits / Math.max(1, expected),
    cents: median(errors),
    delay: median(delays),
    attacks,
    detected: delays.length,
  };
}

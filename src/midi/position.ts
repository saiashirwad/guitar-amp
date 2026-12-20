/** Arrays run in physical order from the lowest string to the highest.
 * Open pitches exclude the capo. Measure stiffness with the capo installed. */
export interface Setup {
  open: number[];
  capo: number;
  frets: number;
  stiffness?: number[];
}

export interface Position {
  /** 1 denotes the high string. */
  string: number;
  /** Relative to the capo, 0 denotes an open string. */
  fret: number;
}

export interface Estimate {
  best: Position;
  alternatives: Position[];
  confident: boolean;
}

/** Enumerate playable positions before any MIDI transpose or pitch correction.
 * Call with the attack pitch. Keep that anchor fixed as the note bends. */
export function estimatePosition(
  setup: Setup,
  midi: number,
  stiffness?: number | null,
  previous?: Position,
): Estimate | null {
  const { open, capo, frets } = setup;
  if (
    !Number.isFinite(midi) ||
    !Number.isInteger(capo) ||
    capo < 0 ||
    !Number.isInteger(frets) ||
    capo > frets
  )
    return null;
  const pitch = Math.round(midi);
  const candidates: Array<{ position: Position; error: number; cost: number }> =
    [];
  for (let i = 0; i < open.length; i++) {
    const fret = pitch - open[i] - capo;
    if (!Number.isInteger(fret) || fret < 0 || fret + capo > frets) continue;
    const string = open.length - i;
    const reference = setup.stiffness?.[i];
    // String stiffness scales inversely with the square of speaking length.
    const error =
      stiffness && stiffness > 0 && reference && reference > 0
        ? Math.abs(Math.log(stiffness / (reference * 2 ** (fret / 6))))
        : Infinity;
    // Open strings don't require a hand shift. Continuity only resolves close
    // matches and must never promote a guess to a confident measurement.
    const travel =
      previous && previous.fret && fret ? Math.abs(previous.fret - fret) : 0;
    const distance = previous ? Math.abs(previous.string - string) : 0;
    const cost =
      (Number.isFinite(error) ? error : 0.5) +
      Math.min(0.12, 0.014 * travel + 0.009 * distance);
    candidates.push({ position: { string, fret }, error, cost });
  }
  if (!candidates.length) return null;
  candidates.sort(
    (a, b) => a.cost - b.cost || a.position.fret - b.position.fret,
  );
  const [winner, ...others] = candidates;
  return {
    best: winner.position,
    alternatives: others.map((x) => x.position),
    confident:
      others.length === 0 ||
      (winner.error < Math.log(1.25) &&
        others.every(
          (x) =>
            Number.isFinite(x.error) && x.error - winner.error > Math.log(1.35),
        )),
  };
}

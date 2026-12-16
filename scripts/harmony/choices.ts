import { type Chord, type Anchor, register, voicings } from "./voicings.ts";

export interface Round {
  pitch: number;
  mode: Anchor;
  pair: [Chord, Chord];
  seen: string[];
}

// A common melody note doesn't count as similarity. Compare the other voices,
// the register of the bass and the intervals above it.
function similarity(a: Chord, b: Chord, mode: Anchor) {
  const tones = (c: Chord) =>
    new Set(
      c.notes
        .slice(mode === "bass" ? 1 : 0, mode === "top" ? -1 : undefined)
        .map((n) => n % 12),
    );
  const first = tones(a),
    second = tones(b);
  let shared = 0;
  for (const n of first) if (second.has(n)) shared++;
  const outer = mode === "bass" ? "top" : "bass";
  const distance = Math.abs(a[outer] - b[outer]);
  return (
    shared / Math.max(first.size, second.size) +
    0.36 * (distance === 0 ? 1 : 1 / (1 + distance)) +
    (a.quality === b.quality ? 0.13 : 0)
  );
}

function rank(c: Chord) {
  const favored = [
    "",
    "m",
    "maj7",
    "m7",
    "add9",
    "sus2",
    "7",
    "sus4",
    "maj9",
    "m9",
  ];
  const i = favored.indexOf(c.quality);
  return c.cost * 0.13 + (i === -1 ? 1.45 : i * 0.1);
}

function fresh(options: Chord[], seen: string[], count: number) {
  const available = options.filter((c) => !seen.includes(c.name));
  return available.length >= count
    ? available
    : options.filter((c) => !seen.slice(-2).includes(c.name));
}

export function start(key: number, mode: Anchor, seen: string[] = []): Round {
  const pitch = register(key, mode);
  const options = fresh(voicings(pitch, mode), seen, 2);
  const demo = mode === "top" && pitch === 62 && !seen.length;
  // D4 ends the Blues lead demo. These grips even keep the same finger on D.
  const a =
    (demo && options.find((c) => c.name === "Cadd9")) ||
    options.toSorted((x, y) => rank(x) - rank(y))[0];
  function cost(b: Chord) {
    const minor = (s: string) => s.startsWith("m") && !s.startsWith("maj");
    const contrast = minor(a.quality) !== minor(b.quality);
    return rank(b) + similarity(a, b, mode) - Number(contrast) * 0.48;
  }
  const b =
    (demo && options.find((c) => c.name === "B♭maj7")) ||
    options.filter((c) => c !== a).sort((x, y) => cost(x) - cost(y))[0];
  return {
    pitch,
    mode,
    pair: [a, b],
    seen: [...seen, a.name, b.name].slice(-voicings(pitch, mode).length),
  };
}

export function closer(round: Round, index: 0 | 1): Round {
  const { pitch, mode, pair, seen } = round;
  const winner = pair[index],
    other = pair[1 - index];
  const pool = voicings(pitch, mode).filter((c) => c !== winner && c !== other);
  const options = fresh(pool, seen, 1);
  const cost = (c: Chord) =>
    rank(c) * 0.28 +
    similarity(c, other, mode) * 0.42 -
    similarity(c, winner, mode);
  const next = options.toSorted((x, y) => cost(x) - cost(y))[0];
  return {
    ...round,
    pair: index === 0 ? [winner, next] : [next, winner],
    seen: [
      ...seen.filter((name) => name !== winner.name),
      winner.name,
      next.name,
    ].slice(-pool.length - 2),
  };
}

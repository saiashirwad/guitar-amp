import type { Candidate } from "./tracker.ts";
import type { Peak } from "./poly-evidence.ts";
import { hz } from "./notes.ts";

type Held = { pitch: Candidate; age: number };
const distance = (a: number, b: number) => Math.abs(a - b);
const midi = (frequency: number) => 69 + 12 * Math.log2(frequency / 440);

// The spectral tracker already orders peaks by descending magnitude.
function near(peaks: Peak[], frequency: number, width: number) {
  for (const peak of peaks)
    if (Math.abs(peak.hz - frequency) < frequency * width) return peak;
}
export function resolveHarmonicOverlaps(
  pitches: Candidate[],
  peaks: Peak[],
  held: Held[],
  voices: number,
  prior: Peak[],
) {
  if (!pitches.length || !peaks.length) return;
  // In larger voicings multiple strings can explain the same partials.
  // Leave them to the chord model to avoid sustaining old attacks.
  let settled = 0;
  for (const voice of held) if (voice.age >= 3 && ++settled > 3) return;
  recoverNewNotes(pitches, peaks, held, voices, prior);
  suppressDoubledOctaves(pitches, peaks, held);
  followMovingNotes(pitches, peaks, held, voices);
}

function recoverNewNotes(
  pitches: Candidate[],
  peaks: Peak[],
  held: Held[],
  voices: number,
  prior: Peak[],
) {
  const top = peaks[0].strength;
  // A fresh string at a low harmonic of a bass note can hide entirely
  // within its harmonic series. Three peaks must rise together while the
  // lower note stays steady. Follow the measured pitch through any bend.
  const before = (freq: number) => near(prior, freq, 0.018)?.strength ?? 0;
  for (const n of held) {
    if (n.age < 9 || pitches.length >= voices) continue;
    const f = hz(n.pitch.midi);
    const bass = near(peaks, f, 0.015);
    if (!bass || bass.strength < top * 0.38) continue;
    if (Math.abs(before(f) / bass.strength - 1) > 0.1) continue;
    for (let ratio = 2; ratio <= 4 && pitches.length < voices; ratio++) {
      const root = f * ratio;
      const upper = near(peaks, root, 0.016);
      if (
        !upper ||
        upper.strength < bass.strength * 0.45 ||
        before(root) > upper.strength * 0.72
      )
        continue;
      const key = midi(upper.hz);
      if (key > 81 || pitches.some((p) => distance(p.midi, key) < 0.8))
        continue;
      const second = near(peaks, root * 2, 0.016),
        third = near(peaks, root * 3, 0.016);
      if (
        !second ||
        !third ||
        Math.max(second.strength, upper.strength) < bass.strength * 0.64 ||
        second.strength < bass.strength * 0.39 ||
        third.strength < bass.strength * 0.2 ||
        before(2 * root) > second.strength * 0.55 ||
        before(3 * root) > third.strength * 0.5
      )
        continue;
      pitches.push({
        midi: key,
        velocity: Math.min(1, Math.sqrt(5 * upper.strength)),
        verified: true,
        supported: true,
        overlapping: true,
      });
    }
  }
}

function suppressDoubledOctaves(
  pitches: Candidate[],
  peaks: Peak[],
  held: Held[],
) {
  const top = peaks[0].strength;
  // When the pickup strongly emphasizes the second harmonic, the model
  // can identify both the played pitch and that same peak as another voice.
  // Require odd-partial support and a weak fundamental for this veto.
  for (let i = 0; i < pitches.length; i++) {
    const lower = pitches[i];
    if (!lower.supported || lower.midi > 69) continue;
    const f = hz(lower.midi);
    const upper = pitches.find((p) => distance(p.midi, lower.midi + 12) < 0.22);
    if (!upper) continue;
    const first = near(peaks, f, 0.018),
      second = near(peaks, f * 2, 0.013),
      third = near(peaks, f * 3, 0.013);
    if (
      !second ||
      !third ||
      (!first && !near(peaks, 4 * f, 0.011)) ||
      second.strength < 0.55 * top ||
      (first?.strength ?? 0) > 0.34 * second.strength ||
      third.strength < 0.26 * second.strength
    )
      continue;
    if (
      held.some((n) => n.age >= 3 && distance(n.pitch.midi, upper.midi) < 0.45)
    )
      continue;
    const index = pitches.indexOf(upper);
    pitches.splice(index, 1);
    if (index < i) i--;
  }
}

function followMovingNotes(
  pitches: Candidate[],
  peaks: Peak[],
  held: Held[],
  voices: number,
) {
  const top = peaks[0].strength;
  // Resolve pitch collisions when a moving voice lands on a partial of
  // another note. A prior alone must never keep a released note sounding.
  for (const n of held) {
    if (!n.pitch.verified || (n.age < 7 && !n.pitch.overlapping)) continue;
    const prev = n.pitch.midi;
    const base = pitches.find(
      (q) =>
        distance(q.midi + 12, prev) < 2.55 ||
        distance(q.midi + 19.02, prev) < 2.55,
    );
    if (!base) continue;
    const root = hz(prev);
    const second = near(peaks, root * 2, 0.044);
    if (!second || second.strength < top * 0.21) continue;
    const third = near(peaks, second.hz * 1.5, 0.018);
    if (!third || third.strength < top * 0.085) continue;
    const voiced = near(peaks, second.hz / 2, 0.021);
    if (!voiced || voiced.strength < top * 0.09) {
      const fourth = near(peaks, second.hz * 2, 0.015);
      if (
        !fourth ||
        fourth.strength < top * 0.09 ||
        second.strength < top * 0.38
      )
        continue;
    }
    // Bound a single hop during a collision. If the second and third
    // partials shift together, the trajectory is more reliable than the
    // fundamental, which can be pulled toward a ringing lower note.
    const center = 0.6 * midi(second.hz / 2) + 0.4 * midi(third.hz / 3);
    const key = Math.min(prev + 0.48, Math.max(prev - 0.48, center));
    const match = pitches.find((p) => distance(p.midi, key) < 0.87);
    if (!match && pitches.length >= voices) continue;
    if (!match)
      pitches.push({
        midi: key,
        velocity: Math.min(
          1,
          Math.sqrt(5 * Math.max(second.strength, voiced?.strength ?? 0)),
        ),
        verified: true,
        supported: true,
        overlapping: true,
      });
    else {
      match.midi = key;
      match.verified = true;
      match.uncertain = false;
    }
    const bass = near(peaks, hz(base.midi), 0.055);
    if (bass && bass.strength > top * 0.4) base.midi = midi(bass.hz);
    for (const p of pitches) {
      if (
        (distance(p.midi, key + 12) < 0.27 ||
          distance(p.midi, key + 19.02) < 0.28) &&
        !held.some((t) => t.age >= 3 && distance(t.pitch.midi, p.midi) < 0.5)
      )
        p.uncertain = true;
    }
  }
}

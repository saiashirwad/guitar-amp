import type { Pitch } from "./tracker.ts";
export type PitchMode = "snap" | "bend" | "exact";

export const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
export function label(midi: number) {
  const n = Math.round(midi);
  return (
    ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"][n % 12] +
    (Math.floor(n / 12) - 1)
  );
}

// Match closest pairs globally. Ranking by amplitude can reorder a chord
// from one hop to the next, so input indices alone cannot identify voices.
export function matchPitches(pitches: Pitch[], previous: [number, number][]) {
  const matches = new Map<number, number>();
  if (!previous.length || !pitches.length) return matches;
  const busy = new Set<number>();
  const pairs = pitches.flatMap((p, i) =>
    previous.map(([id, last]) => ({ i, id, d: Math.abs(p.midi - last) })),
  );
  for (const { i, id, d } of pairs.sort((a, b) => a.d - b.d)) {
    if (d > 0.82 || matches.has(i) || busy.has(id)) continue;
    matches.set(i, id);
    busy.add(id);
  }
  return matches;
}

// Preserve a voice's MIDI channel across frames, even when a bend crosses
// another semitone. The receiving instrument must use the same bend range.
interface Voice {
  key: number;
  last: number;
  wheel: number;
  center: number;
}
export type Send = (bytes: number[]) => void;
export class Notes {
  private voices = new Map<number, Voice>();
  send: Send;
  constructor(send: Send) {
    this.send = send;
  }
  private release(channel: number, v: Voice) {
    this.send([0x80 + channel, v.key, 0]);
    if (v.wheel !== 8192) this.send([0xe0 + channel, 0, 64]);
    this.voices.delete(channel);
  }
  stop() {
    for (const [ch, v] of this.voices) this.release(ch, v);
  }
  update(
    input: Pitch[],
    mode: PitchMode,
    transpose: number,
    bendRange = 2,
  ): Pitch[] {
    const pitches = input.slice(0, 8).map((p) => ({
      ...p,
      midi: Math.max(0, Math.min(127, p.midi + transpose)),
    }));
    const matches = matchPitches(
      pitches,
      Array.from(this.voices, ([ch, v]) => [ch, v.last]),
    );
    const busy = new Set(matches.values());
    for (const [ch, v] of this.voices) if (!busy.has(ch)) this.release(ch, v);
    return pitches.map(({ midi, velocity, attack }, i) => {
      let ch = matches.get(i);
      if (ch === undefined) {
        ch = 0;
        while (this.voices.has(ch)) ch++;
      }
      let voice = this.voices.get(ch);
      if (voice && attack) {
        this.release(ch, voice);
        voice = undefined;
      }
      const raw = midi,
        center = voice?.center ?? midi;
      if (mode === "snap") {
        midi =
          voice && Math.abs(midi - voice.key) < 0.58
            ? voice.key
            : Math.round(midi);
      } else if (mode === "bend") {
        // Center small tuning offsets at the attack. Keep deliberate motion,
        // including bends that travel all the way through another note.
        const delta = midi - center;
        // Preserve small vibrato as well as full bends.
        midi = Math.round(center) + delta;
      }
      // Allow two cents of overshoot at the end of a centered bend.
      const limit =
        mode === "snap" ? 0.5 : bendRange + (mode === "bend" ? 0.02 : 0);
      if (voice && Math.abs(midi - voice.key) > limit) {
        this.release(ch, voice);
        voice = undefined;
      }
      const key = voice?.key ?? Math.round(midi);
      const wheel = Math.min(
        16383,
        Math.max(0, Math.round(8192 + (8192 * (midi - key)) / bendRange)),
      );
      if (wheel !== voice?.wheel)
        this.send([0xe0 + ch, wheel & 127, wheel >> 7]);
      if (!voice)
        this.send([
          0x90 + ch,
          key,
          Math.max(1, Math.min(127, Math.round(velocity * 127))),
        ]);
      this.voices.set(ch, { key, wheel, last: raw, center });
      return { midi, velocity, attack };
    });
  }
}

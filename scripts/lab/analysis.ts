import type { Pitch } from "../../src/midi/tracker.ts";
import { Listener } from "../../src/midi/listener.ts";
import { rate, frequencyTrace, type Fixture } from "./fixtures.ts";

type Note = Pitch & { attack?: boolean; onsetSample?: number };
export type Trace = { hop: number; frames: Note[][] };
export type Report = {
  name: string;
  description: string;
  pcm: string;
  solo: Trace;
  poly: Trace;
  truth?: Trace;
};
export function analyze(f: Fixture, solo: boolean): Trace {
  const detector = new Listener(rate, solo ? "solo" : "poly");
  const hop = solo ? 256 : 512;
  const frames: Note[][] = [[]];
  for (let end = hop; end < f.audio.length; end += hop) {
    const notes: Note[] =
      detector.push(f.audio.subarray(end - hop, end), 1) ?? [];
    frames.push(
      notes.map((n) => ({
        midi: +n.midi.toFixed(4),
        velocity: +n.velocity.toFixed(3),
        ...(n.attack ? { attack: true } : {}),
      })),
    );
  }
  return { hop, frames };
}
export function truth(f: Fixture): Trace | undefined {
  if (!f.plucks) return;
  const hop = 256;
  const frames: Note[][] = [];
  for (let i = 0; i < f.audio.length; i += hop) {
    const t = i / rate;
    frames.push(
      f.plucks
        .filter((p) => t >= p.start && t < p.start + p.duration)
        .map((p) => ({
          midi: +frequencyTrace(p, t).toFixed(4),
          velocity: p.strength,
          ...(t - p.start < hop / rate
            ? { attack: true, onsetSample: Math.round(p.start * rate) }
            : {}),
        })),
    );
  }
  return { hop, frames };
}

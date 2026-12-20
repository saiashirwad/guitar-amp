import { attackStart } from "./attack.ts";
import type { Pitch } from "./tracker.ts";
import { Stretch, stretchFrames } from "./stretch.ts";
import type { Setup, Estimate, Position } from "./position.ts";
import { fingering } from "./fingering.ts";
import { ChordModel } from "./chord.ts";

export interface PlayedNote {
  id: number;
  key: number;
  midi: number;
  velocity: number;
  start: number;
  position: Estimate | null;
  inferred: boolean;
}
export interface Transcription {
  frame: number;
  notes: PlayedNote[];
}
export interface TranscriptionConfig {
  rate: number;
  setup: Setup;
  poly: boolean;
  threshold: number;
}
export type AnalysisPacket =
  { frame: number; pitches: Pitch[] } | { frame: number; audio: Float32Array };
interface Voice extends PlayedNote {
  measured?: boolean;
  stiffness?: number;
}
export class Transcriber {
  private rate: number;
  private setup: Setup;
  private threshold: number;
  private stretch?: Stretch;
  private model?: ChordModel;
  private history: Float32Array;
  private end = 0;
  private lastChord = 0;
  private lastPaint = -Infinity;
  private recent?: Position;
  private recentAt = 0;
  private sequence = 0;
  private voices: Voice[] = [];
  private supplemental: Voice[] = [];
  private candidates = new Set<number>();
  private dirty = false;

  constructor({ rate, setup, threshold, poly }: TranscriptionConfig) {
    this.setup = setup;
    this.rate = rate;
    this.threshold = threshold * 0.0035;
    this.history = new Float32Array(Math.ceil(rate * 0.26));
    if (setup.stiffness) this.stretch = new Stretch(rate);
    if (poly)
      this.model = new ChordModel(
        rate,
        Math.min(...setup.open) + setup.capo,
        Math.max(...setup.open) + setup.frets,
      );
  }

  setThreshold(value: number) {
    this.threshold = value * 0.0035;
  }
  private voice(p: Pitch, start: number, inferred = false): Voice {
    return {
      id: ++this.sequence,
      key: Math.round(p.midi),
      start,
      midi: p.midi,
      velocity: p.velocity,
      position: null,
      inferred,
    };
  }
  private onset(frame: number) {
    // Align to the first audible sample following the quiet part of a pick.
    const earliest = Math.max(
      0,
      frame - Math.round(this.rate * (this.model ? 0.075 : 0.052)),
      this.end - this.history.length,
    );
    const stop = Math.min(frame, this.end);
    const floor = Math.max(0, earliest - this.end + this.history.length);
    const until = stop - this.end + this.history.length;
    const i = attackStart(this.history, floor, until, this.rate);
    return i < 0 ? frame : this.end - this.history.length + i;
  }
  private track(pitches: Pitch[], frame: number) {
    const previous = new Set(this.voices);
    this.voices = pitches
      .filter((p) => p.velocity > this.threshold)
      .map((p) => {
        const prior = [...previous].sort(
          (a, b) => Math.abs(a.midi - p.midi) - Math.abs(b.midi - p.midi),
        )[0];
        if (prior && Math.abs(prior.midi - p.midi) < 0.86 && !p.attack) {
          previous.delete(prior);
          prior.midi = p.midi;
          prior.velocity = p.velocity;
          return prior;
        }
        this.dirty = true;
        const note = this.voice(p, this.onset(frame));
        if (this.voices.length)
          note.start = Math.max(
            note.start,
            frame - Math.round(this.rate * 0.022),
          );
        return note;
      });
    if (previous.size > 0) this.dirty = true;
    if (this.voices.length !== 1)
      for (const n of this.voices) n.measured = true;
    if (this.dirty) {
      this.supplemental = [];
      this.candidates.clear();
    }
  }
  private measure() {
    const n = this.voices[0];
    if (!this.stretch || !n || n.measured || this.voices.length !== 1) return;
    const size = stretchFrames(this.rate, n.key);
    const index = this.history.length - (this.end - n.start);
    if (index + size > this.history.length) return;
    if (index >= 0 && Math.abs(n.key - n.midi) < 0.55) {
      const b = this.stretch.fit(
        this.history.subarray(index, index + size),
        n.key,
      );
      if (b !== null) {
        n.stiffness = b;
        this.dirty = true;
      }
    }
    n.measured = true;
  }
  private refine() {
    const model = this.model;
    if (
      !model ||
      this.voices.length < 2 ||
      this.end - this.lastChord < this.rate * 0.028 ||
      this.end < model.frame
    )
      return;
    // A partial window after an attack looks like a broadband chord.
    // Only extend established polyphony after the transient has passed.
    const started = Math.min(...this.voices.map((v) => v.start));
    const latest = Math.max(...this.voices.map((v) => v.start));
    if (
      this.end - started < model.frame ||
      this.end - latest < this.rate * 0.076
    )
      return;
    this.lastChord = this.end;
    const predictions = model.predict(this.history.subarray(-model.frame));
    // Only supplement a chord when the model independently agrees with the
    // fast detector. Never feed delayed guesses back into the synth or MIDI.
    const agrees =
      this.voices.filter((v) =>
        predictions.some(
          (p) => p.score > 0.6 && Math.abs(v.midi - p.midi) < 0.5,
        ),
      ).length >= 2;
    const next = new Set<number>();
    const extra: Voice[] = [];
    if (agrees)
      for (const p of predictions) {
        if (this.voices.length + extra.length >= this.setup.open.length) break;
        if (
          this.voices.some(
            (v) => Math.abs(v.midi - p.midi) < 0.86 || v.key === p.midi,
          )
        )
          continue;
        const prev = this.supplemental.find((v) => v.key === p.midi);
        // Distant upper partials frequently score as additional voices.
        // Require independent support in the chord's existing register.
        const top = Math.max(...this.voices.map((n) => n.midi));
        if (p.midi > top + 12 || p.score < (prev ? 0.55 : 0.74)) continue;
        next.add(p.midi);
        if (this.candidates.has(p.midi))
          extra.push(
            prev ??
              this.voice(
                { midi: p.midi, velocity: 0 },
                this.end - Math.round(this.rate * 0.064),
                true,
              ),
          );
      }
    if (
      extra.length !== this.supplemental.length ||
      extra.some((v, i) => v !== this.supplemental[i])
    )
      this.dirty = true;
    this.candidates = next;
    this.supplemental = extra;
  }
  push(packet: AnalysisPacket): Transcription | undefined {
    if ("pitches" in packet) {
      this.track(packet.pitches, packet.frame);
      return;
    }
    const { frame, audio } = packet;
    if (this.end && frame !== this.end + audio.length) this.history.fill(0);
    this.history.copyWithin(0, audio.length);
    this.history.set(audio, this.history.length - audio.length);
    this.end = frame;
    this.measure();
    this.refine();
    if (
      !this.dirty &&
      (!this.voices.length || frame - this.lastPaint < this.rate * 0.016)
    )
      return;
    const notes = [...this.voices, ...this.supplemental];
    if (this.dirty) {
      const options = fingering(
        this.setup,
        notes.map((n) => ({
          key: n.key,
          stiffness: n.stiffness,
          previous: n.position?.best,
        })),
        frame - this.recentAt < this.rate * 1.6 ? this.recent : undefined,
      );
      notes.forEach((n, i) => (n.position = options[i]));
      this.dirty = false;
    }
    if (notes[0]?.position) {
      this.recent = notes[0].position.best;
      this.recentAt = frame;
    }
    this.lastPaint = frame;
    return {
      frame,
      notes: notes.map(
        ({ id, key, midi, velocity, start, position, inferred }) => ({
          id,
          key,
          midi,
          velocity,
          start,
          position,
          inferred,
        }),
      ),
    };
  }
}

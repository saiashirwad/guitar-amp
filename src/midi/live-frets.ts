import { fingering } from "./fingering.ts";
import { matchPitches } from "./notes.ts";
import type { Position, Setup } from "./position.ts";
import type { Pitch } from "./tracker.ts";
import type { PlayedNote, Transcription } from "./transcription.ts";

export interface Pick {
  id: number;
  key: number;
  frame: number;
  connected: boolean;
}
export interface Fit {
  id: number;
  stiffness: number;
  frame: number;
}
interface Active extends PlayedNote {
  stiffness?: number;
}

// The accepted guitar detections own the lifetime of every marker. A worker
// may refine a single string, but never start, prolong or revive a voice.
export class LiveFrets {
  private setup: Setup;
  private rate: number;
  private sequence = 0;
  private active: Active[] = [];
  private pending?: number;
  private hand?: Position;
  private handFrame = -Infinity;
  private frame = 0;
  private solo: boolean;
  constructor(setup: Setup, rate: number, solo = false) {
    this.solo = solo;
    this.setup = setup;
    this.rate = rate;
  }

  get current(): Transcription {
    return { frame: this.frame, notes: this.active };
  }

  private place() {
    const last =
      this.frame - this.handFrame < 1.6 * this.rate ? this.hand : undefined;
    const positions = fingering(
      this.setup,
      this.active.map((n) => ({
        key: n.key,
        stiffness: n.stiffness,
        previous: n.position?.best,
        settled: this.frame - n.start >= this.rate * 0.1,
      })),
      last,
    );
    const single = positions[0];
    if (
      this.solo &&
      !this.setup.stiffness &&
      single?.alternatives.length &&
      (last || single.best.fret)
    ) {
      // Melody lines tend to stay in a compact hand position. A middle
      // register prior avoids collapsing each fresh phrase to the nut.
      const cost = (p: Position) =>
        Math.abs(p.fret - 7) * 0.4 +
        (last
          ? Math.abs(p.fret - last.fret) + Math.abs(p.string - last.string)
          : 0);
      const [best, ...alternatives] = [
        single.best,
        ...single.alternatives,
      ].sort((a, b) => cost(a) - cost(b));
      positions[0] = { best, alternatives, confident: false };
    }
    this.active.forEach((n, i) => (n.position = positions[i]));
  }

  update(pitches: Pitch[], frame: number): Pick | undefined {
    this.frame = frame;
    const before = this.active;
    const matches = matchPitches(
      pitches,
      before.map((n, i) => [i, n.midi]),
    );
    let picked = false;
    this.active = pitches.map((p, i) => {
      const index = matches.get(i);
      if (index !== undefined && !p.attack) {
        const held = before[index];
        held.midi = p.midi;
        held.velocity = p.velocity;
        return held;
      }
      picked = true;
      return {
        id: ++this.sequence,
        key: Math.round(p.midi),
        start: frame,
        midi: p.midi,
        velocity: p.velocity,
        inferred: false,
        position: null,
      };
    });
    // Chord voices can pass confirmation a few hops apart. A fit made
    // while only the first voice was confirmed may already contain the
    // other strings' partials. Keep older, isolated arpeggio fits intact.
    if (picked && this.active.length > 1) {
      for (const note of this.active) {
        if (note.stiffness && frame - note.start < 0.08 * this.rate)
          note.stiffness = undefined;
      }
    }
    // Lifting another finger doesn't move a held note to an easier fret.
    if (
      picked ||
      (before.length !== this.active.length &&
        this.active.some((n) => !n.position))
    )
      this.place();
    const first = this.active[0];
    if (first?.position) {
      this.hand = first.position.best;
      this.handFrame = frame;
    }
    if (this.active.length !== 1 || Math.abs(first.midi - first.key) > 0.55) {
      this.pending = undefined;
      return;
    }
    if (!picked) return;
    this.pending = undefined;
    if (!this.setup.stiffness || !first.position?.alternatives.length) return;
    this.pending = first.id;
    return {
      id: first.id,
      key: first.key,
      frame,
      connected: before.length > 0,
    };
  }

  refine(fit: Fit) {
    const note = this.active[0];
    if (
      fit.id !== this.pending ||
      note?.id !== fit.id ||
      this.active.length !== 1
    )
      return false;
    this.pending = undefined;
    if (this.frame - fit.frame > this.rate * 0.05) return false;
    note.stiffness = fit.stiffness;
    this.place();
    this.hand = note.position?.best;
    return true;
  }
}

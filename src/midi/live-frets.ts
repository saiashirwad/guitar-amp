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
  private firstOfStrum?: number;
  private prior?: Position;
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

  // Only the screen waits for placement. MIDI and the session log still
  // receive the original detection on its first audio frame.
  get display(): Transcription {
    const notes = this.active.filter((note) => {
      const age = (this.frame - note.start) / this.rate;
      if (this.solo) {
        // A missing fit must never leave a sustained note invisible.
        return (
          note.id !== this.pending || age >= (note.key < 35 ? 0.085 : 0.05)
        );
      }
      // Suppress one-hop flashes. A strum can initially look like one
      // ambiguous string, even if an isolated fit arrives immediately.
      if (note.id === this.firstOfStrum && age < 0.055) return false;
      return age > 0;
    });
    return { frame: this.frame, notes };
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
    if (picked)
      this.prior =
        frame - this.handFrame < 0.5 * this.rate ? this.hand : undefined;
    const first = this.active[0];
    if (this.active.length !== 1) this.firstOfStrum = undefined;
    else if (picked)
      this.firstOfStrum = first.position?.alternatives.length
        ? first.id
        : undefined;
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
    // Resolve close fits in a melody against the preceding played note,
    // never against a provisional guess for this same pick.
    const options = note.position;
    if (
      this.solo &&
      options?.best.fret &&
      !options.confident &&
      this.prior?.fret
    ) {
      const prior = this.prior;
      const same = options.alternatives.find(
        (p) =>
          p.fret > 0 &&
          p.string === prior.string &&
          Math.abs(p.fret - prior.fret) <= 3,
      );
      if (same) {
        const open =
          this.setup.stiffness?.[this.setup.open.length - same.string];
        if (
          open &&
          Math.abs(Math.log(fit.stiffness / (open * 2 ** (same.fret / 6)))) <
            Math.log(1.25)
        ) {
          note.position = {
            best: same,
            alternatives: [
              options.best,
              ...options.alternatives.filter((p) => p !== same),
            ],
            confident: false,
          };
        }
      }
    }
    this.hand = note.position?.best;
    return true;
  }
}

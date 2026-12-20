import type { Candidate, Pitch } from "./tracker.ts";

// The spectral tracker returns a ranked set of candidates. A note must
// survive separate attack and release thresholds before it can play.
export class Focus {
  private previous: Pitch[] = [];
  private waiting: { pitch: Pitch; frames: number }[] = [];
  private peak = 0;
  reset() {
    this.previous = [];
    this.waiting = [];
    this.peak = 0;
  }
  select(pitches: Candidate[], solo: boolean) {
    const top = pitches[0];
    // Velocity is square-root compressed. Suppress noise and the fading
    // remnants of previously struck strings relative to recent playing.
    this.peak = Math.max(this.peak * 0.972, top?.velocity ?? 0);
    if (!top || top.velocity < Math.max(0.105, this.peak * 0.21)) {
      this.previous = [];
      this.waiting = [];
      return [];
    }
    const before = this.previous;
    const pending: typeof this.waiting = [];
    const lead = before[0];
    const result: Pitch[] = [];
    const confirm = (pitch: Pitch, frames: number) => {
      const prior = this.waiting.find(
        (a) => Math.abs(a.pitch.midi - pitch.midi) < 0.65,
      );
      const count = (prior?.frames ?? 0) + 1;
      if (count >= frames) return true;
      pending.push({ pitch, frames: count });
      return false;
    };
    if (solo) {
      // Keep continuous bends responsive. Confirm jumps and ignore a brief
      // change in which partial wins at a pick attack.
      if (lead && Math.abs(lead.midi - top.midi) < 0.9) result.push(top);
      else if (confirm(top, 2)) result.push(top);
      else if (lead) result.push(lead);
    } else {
      const max = Math.max(...pitches.map((n) => n.velocity));
      for (const p of pitches) {
        const held = before.some((n) => Math.abs(n.midi - p.midi) < 0.65);
        // A gap can sustain a sounding voice but cannot confirm a new one.
        if (p.bridged && !held) continue;
        const primary = p === top;
        let confirmations = primary ? 2 : 3;
        // A strum can briefly put an overtone first or pull a peak across
        // a semitone boundary. Give an ambiguous new key time to settle
        // without quantizing the pitch or delaying motion on held strings.
        if (!held && pitches.length > 1 && !p.verified) {
          if (p.midi > 70) confirmations = 5;
          else if (Math.abs(p.midi - Math.round(p.midi)) > 0.3)
            confirmations = 4;
        }
        if (!primary && !p.verified) {
          const quiet =
            p.velocity < Math.max(0.13, max * (held ? 0.49 : 0.685));
          if (quiet) {
            if (
              !p.supported ||
              p.velocity < Math.max(0.085, max * 0.38) ||
              pitches.length < 3
            )
              continue;
            confirmations = 5;
          }
          // A moving fundamental can leave a near-neighbour behind for a frame.
          if (result.some((q) => Math.abs(q.midi - p.midi) < 1.55)) {
            if (!p.supported || p.midi < 55) continue;
            confirmations = 5;
          }
          const harmonic = result.some((q) => {
            const ratio = 2 ** ((p.midi - q.midi) / 12);
            return ratio >= 1.96 && Math.abs(ratio - Math.round(ratio)) < 0.035;
          });
          if (harmonic && p.velocity < max * (held ? 0.62 : 0.84)) continue;
        }
        if (!held && p.uncertain) continue;
        if (held || confirm(p, confirmations)) result.push(p);
      }
    }
    this.previous = result;
    this.waiting = pending;
    return result;
  }
}

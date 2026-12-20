import { Listener } from "./listener.ts";
import { hz, label } from "./notes.ts";
import { Stretch, stretchFrames } from "./stretch.ts";

export type Pluck = { error: string } | { stiffness: number };
// Require a short mute before every pluck. Never advance on a neighboring string,
// clipped signal, single sine wave or the previous string's ringing tail.
export class StringLesson {
  private rate: number;
  private fit: Stretch;
  private packet: Float32Array;
  private written = 0;
  private silent = 0;
  private ready = false;
  private threshold = 0.003;
  private clipped = false;
  constructor(rate: number) {
    this.rate = rate;
    this.fit = new Stretch(rate);
    this.packet = new Float32Array(Math.round(rate * 0.16));
  }
  push(block: Float32Array, target: number): Pluck | undefined {
    let peak = 0;
    for (const sample of block) peak = Math.max(peak, Math.abs(sample));
    if (!this.ready) {
      this.silent = peak < 0.006 ? this.silent + block.length : 0;
      if (this.silent >= this.rate * 0.055) {
        this.ready = true;
        this.threshold = Math.max(0.003, peak * 3.5);
      }
      return;
    }
    let start = 0;
    if (!this.written) {
      start = block.findIndex((x) => Math.abs(x) >= this.threshold);
      if (start === -1) return;
    }
    this.clipped ||= peak >= 0.998;
    const segment = block.subarray(
      start,
      start + this.packet.length - this.written,
    );
    this.packet.set(segment, this.written);
    this.written += segment.length;
    if (this.written < this.packet.length) return;
    this.written = this.silent = 0;
    this.ready = false;
    if (this.clipped) {
      this.clipped = false;
      return { error: "Clipping. Lower the interface gain and try again." };
    }
    const listener = new Listener(this.rate, "solo", undefined, {
      floorHz: hz(Math.min(target, 40)),
    });
    const votes: number[] = [];
    for (let i = 0; i + 128 <= this.packet.length; i += 128) {
      const p = listener.push(this.packet.subarray(i, i + 128), 1)?.[0];
      if (p && i > this.rate * 0.045) votes.push(p.midi);
    }
    if (votes.length < 4)
      return { error: "No steady pitch. Mute, then pick again." };
    const pitch = votes.sort((a, b) => a - b)[Math.floor(votes.length / 2)];
    if (Math.abs(pitch - target) > 0.45)
      return {
        error: "Heard " + label(pitch) + ". Check tuning and try again.",
      };
    const n = stretchFrames(this.rate, target);
    // Sample the attack and sustain evenly. Drop the extreme fits to
    // limit pick noise and fading partials, then average on the log scale
    // used to compare strings. Only the lesson has this extra audio.
    const fits: number[] = [];
    for (let i = 0; i <= 4; i++) {
      const offset = Math.floor(((this.packet.length - n) * i) / 4);
      const value = this.fit.fit(
        this.packet.subarray(offset, offset + n),
        target,
      );
      if (value !== null) fits.push(value);
    }
    if (fits.length >= 3) {
      const middle = fits.sort((a, b) => a - b).slice(1, -1);
      const sum = middle.reduce((s, value) => s + Math.log(value), 0);
      return { stiffness: Math.exp(sum / middle.length) };
    }
    // With sparse harmonics keep the first valid attack fit.
    for (const offset of [0, Math.floor(n / 2), n]) {
      const stiffness = this.fit.fit(
        this.packet.subarray(offset, offset + n),
        target,
      );
      if (stiffness !== null) return { stiffness };
    }
    return { error: "Weak harmonics. Mute and pick closer to the bridge." };
  }
}

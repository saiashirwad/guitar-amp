import { attackStart } from "./attack.ts";
import { Stretch, stretchFrames } from "./stretch.ts";
import type { Fit, Pick } from "./live-frets.ts";

export interface DryBlock {
  frame: number;
  audio: Float32Array;
}

// The worklet and the MIDI receiver use separate ports. Join the audio and
// the accepted attack by sample number, regardless of which arrives first.
export class PickFit {
  private rate: number;
  private lookback: number;
  private stretch: Stretch;
  private pending?: Pick;
  private history: Float32Array;
  private end = 0;
  private length = 0;
  constructor(rate: number, poly: boolean) {
    this.rate = rate;
    this.lookback = Math.round(rate * (poly ? 0.075 : 0.052));
    this.stretch = new Stretch(rate);
    this.history = new Float32Array(Math.ceil(rate * 0.2));
  }
  push(packet: DryBlock | Pick): Fit | undefined {
    if ("audio" in packet) {
      const { audio, frame } = packet;
      if (this.end + audio.length !== frame) this.length = 0;
      this.history.copyWithin(0, audio.length);
      this.history.set(audio, this.history.length - audio.length);
      this.length = Math.min(this.history.length, this.length + audio.length);
      this.end = frame;
    } else this.pending = packet;
    const pick = this.pending;
    if (!pick || this.end < pick.frame) return;
    const offset = this.end - this.history.length;
    const stop = pick.frame - offset;
    const floor = Math.max(
      this.history.length - this.length,
      stop - this.lookback,
    );
    if (stop <= floor) {
      this.pending = undefined;
      return;
    }
    const attack = attackStart(this.history, floor, stop, this.rate);
    let start = attack < 0 ? stop : attack;
    if (pick.connected)
      start = Math.max(start, stop - Math.round(this.rate * 0.022));
    const size = stretchFrames(this.rate, pick.key);
    if (start + size > this.history.length) return;
    this.pending = undefined;
    const stiffness = this.stretch.fit(
      this.history.subarray(start, start + size),
      pick.key,
    );
    if (stiffness !== null) return { id: pick.id, stiffness, frame: this.end };
  }
}

import { Tracker, type Pitch } from "./tracker.ts";
import { SoloTracker } from "./solo.ts";
import { Focus } from "./focus.ts";

export type ListenMode = "solo" | "poly";
export interface Tuning {
  /** Frequency of the lowest sounding open string, including any capo. */
  floorHz?: number;
  strings?: number;
}
export interface Tracking extends Tuning {
  epoch: number;
  mode: ListenMode | null;
}
export interface Detection {
  epoch: number;
  pitches: Pitch[];
  frame: number;
}

// A mirrored ring gives the tracker a contiguous window after wraparound.
// Feed each audio block once, independent of display refresh and UI load.
export class Listener {
  private ring: Float32Array;
  private cursor = 0;
  private until: number;
  private stride: number;
  private decimation: number;
  private sum = 0;
  private count = 0;
  private tracker: Tracker | SoloTracker;
  private focus?: Focus;
  private audible = false;
  constructor(
    rate: number,
    mode: ListenMode,
    kernel?: WebAssembly.Module,
    tuning: Tuning = {},
  ) {
    this.decimation = Math.max(1, Math.round(rate / 48000));
    const native = rate / this.decimation;
    const solo = mode === "solo";
    this.tracker = solo
      ? new SoloTracker(native, kernel, tuning.floorHz)
      : new Tracker(native, tuning.strings, tuning.floorHz);
    this.ring = new Float32Array(2 * this.tracker.window);
    if (!solo) this.focus = new Focus();
    this.until = this.stride = solo ? 256 : 512;
  }
  push(samples: Float32Array, gain: number): Pitch[] | undefined {
    const size = this.ring.length / 2;
    let result;
    for (let i = 0; i < samples.length; i++) {
      this.sum += samples[i];
      if (++this.count < this.decimation) continue;
      this.ring[this.cursor] = this.ring[this.cursor + size] =
        (this.sum * gain) / this.decimation;
      this.sum = this.count = 0;
      this.cursor = (this.cursor + 1) & (size - 1);
      if (--this.until) continue;
      this.until = this.stride;
      const raw = this.tracker.analyze(
        this.ring.subarray(this.cursor, this.cursor + size),
      );
      const pitches = this.focus ? this.focus.select(raw, false) : raw;
      if (pitches.length || this.audible) result = pitches;
      this.audible = pitches.length > 0;
    }
    return result;
  }
}

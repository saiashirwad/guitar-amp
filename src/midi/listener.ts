import { Tracker, type Pitch } from "./tracker.ts";
import { SoloTracker } from "./solo.ts";
import { Focus } from "./focus.ts";

export type ListenMode = "solo" | "poly";
export interface Tuning {
  /** Frequency of the lowest sounding open string, including any capo. */
  floorHz?: number;
  strings?: number;
  lowestKey?: number;
  highestKey?: number;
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
  private previous: Pitch[] = [];
  private low: number;
  private high: number;
  constructor(
    rate: number,
    mode: ListenMode,
    kernel?: WebAssembly.Module,
    tuning: Tuning = {},
  ) {
    this.low = tuning.lowestKey ?? -Infinity;
    this.high = tuning.highestKey ?? Infinity;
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
      const detected = this.focus ? this.focus.select(raw, false) : raw;
      // A bend can cross the end of the neck. Only allow a pitch outside
      // the configured range when it continues a sounding string.
      const pitches = detected.filter((p) => {
        const key = Math.round(p.midi);
        return (
          (key >= this.low && key <= this.high) ||
          (!p.attack &&
            this.previous.some((q) => Math.abs(p.midi - q.midi) <= 0.82))
        );
      });
      if (pitches.length || this.previous.length) result = pitches;
      this.previous = pitches;
    }
    return result;
  }
}

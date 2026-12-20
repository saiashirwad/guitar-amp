import { Listener } from "./listener.ts";
import { hz } from "./notes.ts";
import type { Setup } from "./position.ts";
import { Spectrum } from "./spectrum.ts";

export interface TuningReading {
  string: number;
  target: number;
  cents: number;
}

// Read only while the Strings dialog is open. The dedicated monophonic
// estimate works in either playing mode and sees the input before MIDI tuning.
export class OpenStringTuner {
  private setup: Setup;
  private listener: Listener;
  private window: Float32Array;
  private spectrum: Spectrum;
  private binHz: number;
  private written = 0;
  private stride: number;
  private until: number;
  private pitch?: number;
  constructor(rate: number, setup: Setup) {
    this.setup = setup;
    this.listener = new Listener(rate, "solo", undefined, {
      floorHz: hz(Math.min(...setup.open) + setup.capo - 2),
    });
    this.window = new Float32Array(Math.round(rate * 0.12));
    const size = 2 ** Math.ceil(Math.log2(this.window.length * 4));
    this.spectrum = new Spectrum(size, this.window.length);
    this.binHz = rate / size;
    this.until = this.stride = Math.round(rate * 0.08);
  }
  // undefined keeps the last reading, null clears it on a mute or weak signal.
  push(block: Float32Array): TuningReading | null | undefined {
    const n = Math.min(this.window.length, block.length);
    this.window.copyWithin(0, n);
    this.window.set(block.subarray(-n), this.window.length - n);
    this.written = Math.min(this.window.length, this.written + n);
    for (let i = 0; i < block.length; i += 128) {
      const current = this.listener.push(block.subarray(i, i + 128), 1);
      if (current) this.pitch = current[0]?.midi;
    }
    this.until -= block.length;
    if (this.until > 0 || this.written < this.window.length) return;
    this.until = this.stride;
    if (this.pitch === undefined) return null;
    // Refine the fundamental only. Sharp overtones can bias a period estimate.
    const center = hz(this.pitch) / this.binHz;
    const radius = Math.max(2, Math.ceil(center * 0.025));
    const first = Math.max(1, Math.round(center) - radius);
    const last = Math.round(center) + radius;
    const mags = this.spectrum.transform(this.window, last + 1);
    let bin = first;
    for (let i = first + 1; i <= last; i++) if (mags[i] > mags[bin]) bin = i;
    const a = mags[bin - 1],
      b = mags[bin],
      c = mags[bin + 1];
    if (b < 0.0007 || b <= a || b < c) return null;
    const peak = bin + (0.5 * (a - c)) / (a - 2 * b + c);
    const midi = 69 + 12 * Math.log2((peak * this.binHz) / 440);
    const { open, capo } = this.setup;
    const distances = open.map((key) => Math.abs(midi - key - capo));
    const closest = Math.min(...distances);
    if (closest > 2 || distances.filter((d) => d === closest).length !== 1)
      return null;
    const index = distances.indexOf(closest);
    const target = open[index] + capo;
    return {
      string: open.length - index,
      target,
      cents: Math.round(100 * (midi - target)),
    };
  }
}

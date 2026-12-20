import type { Setup } from "./position.ts";
export interface Guitar {
  setup?: Setup;
  pickup?: string;
  name: string;
  gainDb: number;
  sensitivity: number;
  threshold: number;
  calibration?: {
    pitches: number[];
    noise: number;
    light: number;
    strong: number;
  };
}
export function defaultGuitar(name = "Guitar 1"): Guitar {
  return { name, gainDb: 0, sensitivity: 50, threshold: 0 };
}
export function gain(guitar: Pick<Guitar, "gainDb">) {
  return 10 ** (guitar.gainDb / 20);
}
// Keep the top of the range available to harder attacks, even on a light curve.
export function velocity(input: number, sensitivity: number) {
  return Math.min(1, Math.max(0, input)) ** (2 ** ((50 - sensitivity) / 45));
}
export function learnGain(peaks: number[]) {
  const active = peaks.filter((n) => n > 0.003).sort((a, b) => a - b);
  if (active.length < 12)
    throw Error("No clear input. Check the channel and play a few notes.");
  if (active.at(-1)! >= 0.995)
    throw Error("Clipping. Lower the interface gain and try again.");
  const hard = active[Math.floor((active.length - 1) * 0.97)];
  return Math.min(24, Math.max(-18, Math.round(20 * Math.log10(0.28 / hard))));
}

import { amplifier } from "../../src/amp/model.ts";
import { presets } from "../../src/amp/presets.ts";
import { hz } from "../../src/midi/notes.ts";
import { type Tone, rate } from "./listen.ts";
import type { Stop } from "./route.ts";

export type Color = "Bare" | "Home" | "Glow" | "Ache";
const tau = 2 * Math.PI;
const env = (t: number, length: number, attack: number, release: number) =>
  Math.max(0, Math.min(1, t / attack, (length - t) / release));
function note(
  out: Float32Array,
  start: number,
  duration: number,
  synth: (t: number) => number,
) {
  const a = Math.round(start * rate),
    end = Math.min(out.length, a + Math.round(duration * rate));
  for (let i = a; i < end; i++) out[i] += synth((i - a) / rate);
}

// Model a pick at a fixed distance from the bridge. Stopping a string farther
// up the neck changes both the pickup position and how its partials decay.
export function guitar(tones: Tone[], stops: Stop[], duration: number) {
  const out = new Float32Array(Math.ceil((duration + 0.65) * rate));
  let seed = 497;
  tones.forEach((tone, i) => {
    const { string, fret, key } = stops[i];
    const length =
      Math.min(tone.end + 0.05, tones[i + 1]?.start ?? Infinity) - tone.start;
    const f = hz(key),
      scale = 2 ** (fret / 12);
    for (let h = 1; h <= 18 && f * h < 12000; h++) {
      const amplitude =
        (0.235 *
          Math.sin(0.13 * Math.PI * scale * h) *
          Math.sin(0.18 * Math.PI * scale * h)) /
        h ** 1.25;
      const w = tau * f * h * (1 + 0.000012 * h * h * (1 + string * 0.35));
      const damping = 0.64 + 0.25 * h + 0.04 * string;
      note(
        out,
        tone.start,
        length,
        (t) =>
          amplitude *
          Math.sin(w * (t + 0.00041 * (1 - Math.exp(-26 * t)))) *
          Math.exp(-t * damping) *
          env(t, length, 0.0015, 0.032),
      );
    }
    note(out, tone.start, 0.04, (t) => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return 0.013 * (seed / 2 ** 32 - 0.5) * Math.exp(-210 * t);
    });
  });
  const amp = amplifier(
    rate,
    presets.find((p) => p.name === "Mateus Asato Clean")!,
  );
  return out.map((x) => amp(x));
}

export function chord(key: number, color: Exclude<Color, "Bare">) {
  const offset = { Home: 0, Glow: 4, Ache: 11 }[color];
  const root = 32 + ((((key - offset - 32) % 12) + 12) % 12);
  const fret = (root - 45 + 24) % 12;
  const a = fret < (color === "Home" ? 2 : 1) ? fret + 12 : fret;
  const name =
    ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"][
      root % 12
    ] + (color === "Home" ? "m9" : "maj9");
  return {
    root,
    name,
    shape: [
      "×",
      a,
      a - (color === "Home" ? 2 : 1),
      a + (color === "Home" ? 0 : 1),
      a,
      "×",
    ],
  };
}

// The final pitch is the root of a minor ninth, major third of a major
// ninth, or major seventh of a major ninth. Keep the upper voice free.
export function harmony(last: Tone, duration: number, color: Color) {
  const out = new Float32Array(Math.ceil((duration + 1.5) * rate));
  if (color === "Bare") return out;
  const { root } = chord(last.key, color);
  const length = Math.max(1.42, last.end - last.start + 0.65);
  const start = last.start + 0.035;
  const intervals =
    color === "Home"
      ? [0, 19, 22, 26, 27]
      : color === "Glow"
        ? [0, 19, 23, 26, 31]
        : [0, 19, 28, 26, 31];
  intervals.forEach((interval, i) => {
    const w = hz(root + interval) * tau;
    const time = start + [0, 0.022, 0.046, 0.08, 0.19][i];
    note(out, time, length, (t) => {
      const a = w * t;
      if (!i)
        return (
          0.128 *
          env(t, length, 0.009, 0.45) *
          Math.exp(-t * 0.81) *
          (Math.sin(a) +
            0.38 * Math.sin(a * 2) * Math.exp(-0.8 * t) +
            0.18 * Math.sin(3 * a) * Math.exp(-t))
        );
      const bell = Math.sin(a * 6.98) * Math.exp(-t * 19);
      return (
        0.054 *
        env(t, length, 0.006, 0.48) *
        Math.exp(-t * 0.84) *
        (Math.sin(a + 0.54 * bell) +
          0.29 * Math.sin(2.002 * a) * Math.exp(-t * 1.9) +
          0.22 * Math.sin(a * 0.997))
      );
    });
  });
  return out;
}

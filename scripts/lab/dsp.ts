import type { Trace } from "./analysis.ts";
import { hz } from "../../src/midi/notes.ts";

/** Reconstruct each trajectory using only a sine, so pitch errors remain audible. */
export function audition(trace: Trace, length: number, rate: number) {
  const out = new Float32Array(length);
  let voices: { midi: number; phase: number; level: number; target: number }[] =
    [];
  for (const [i, notes] of trace.frames.entries()) {
    const free = new Set(voices);
    for (const n of notes) {
      const previous = [...free]
        .filter((v) => Math.abs(n.midi - v.midi) < 1.3)
        .sort(
          (a, b) => Math.abs(a.midi - n.midi) - Math.abs(b.midi - n.midi),
        )[0];
      if (previous && !n.attack) {
        previous.midi = n.midi;
        previous.target = n.velocity;
        free.delete(previous);
      } else
        voices.push({ midi: n.midi, phase: 0, level: 0, target: n.velocity });
    }
    for (const v of free) v.target = 0;
    for (const v of voices) {
      const step = (2 * Math.PI * hz(v.midi)) / rate;
      for (
        let j = i * trace.hop;
        j < Math.min(length, (i + 1) * trace.hop);
        j++
      ) {
        v.level += (v.target - v.level) * 0.01;
        v.phase += step;
        out[j] += 0.14 * Math.sin(v.phase) * v.level;
      }
    }
    voices = voices.filter((v) => v.level > 0.001);
  }
  return out;
}

export const db = (x: number) => 20 * Math.log10(Math.max(1e-7, x));
export function measure(data: Float32Array) {
  let energy = 0,
    peak = 0;
  const steps = 600;
  const wave: number[] = [],
    lower: number[] = [],
    dynamics: number[] = [];
  for (let i = 0; i < steps; i++) {
    const start = Math.floor((i * data.length) / steps),
      end = Math.floor(((i + 1) * data.length) / steps);
    let max = -Infinity,
      min = Infinity,
      sum = 0;
    for (let j = start; j < end; j++) {
      max = Math.max(max, data[j]);
      min = Math.min(min, data[j]);
      sum += data[j] * data[j];
    }
    wave.push(max);
    lower.push(min);
    dynamics.push(db(Math.sqrt(sum / (end - start))));
    peak = Math.max(peak, max, -min);
    energy += sum;
  }
  return { wave, lower, dynamics, rms: Math.sqrt(energy / data.length), peak };
}

export function spectrum(samples: Float32Array) {
  const n = 4096,
    half = n / 2;
  const re = new Float64Array(n),
    im = new Float64Array(n),
    power = new Float64Array(half);
  const reverse = new Uint16Array(n),
    cos = new Float64Array(n),
    sin = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    reverse[i] = (reverse[i >> 1] >> 1) | ((i & 1) * half);
    cos[i] = Math.cos((-2 * Math.PI * i) / n);
    sin[i] = Math.sin((-2 * Math.PI * i) / n);
  }
  let count = 0;
  for (let start = 0; start + n <= samples.length; start += half) {
    im.fill(0);
    for (let j = 0; j < n; j++)
      re[reverse[j]] = samples[start + j] * (1 - cos[j]) * 0.5;
    for (let h = 1; h < n; h *= 2) {
      for (let base = 0; base < n; base += 2 * h)
        for (let j = base, p = 0; j < base + h; j++, p += half / h) {
          const b = j + h,
            r = re[b] * cos[p] - im[b] * sin[p],
            m = re[b] * sin[p] + im[b] * cos[p];
          re[b] = re[j] - r;
          im[b] = im[j] - m;
          re[j] += r;
          im[j] += m;
        }
    }
    for (let j = 0; j < half; j++) power[j] += re[j] ** 2 + im[j] ** 2;
    count++;
  }
  return power.map((v) => db((4 * Math.sqrt(v / count)) / n));
}

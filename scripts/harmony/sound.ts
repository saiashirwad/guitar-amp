import { hz } from "../../src/midi/notes.ts";
import { tuning } from "../ear/route.ts";
import { rate } from "../ear/listen.ts";

const length = rate * 2.5;
const stroke = [0, 0.018, 0.034, 0.049, 0.062, 0.074];
const strings = new Map<number, Float32Array>();

// A stretched string has slightly sharp upper partials. A pick excites some
// more than others and the pickup "hears" them at a second fixed position.
// Damped resonators avoid a trigonometric call per partial per sample.
function pluck(string: number, fret: number) {
  const id = string * 32 + fret;
  const cached = strings.get(id);
  if (cached) return cached;
  const fundamental = hz(tuning[5 - string] + fret);
  const scale = 2 ** (fret / 12);
  const pick = (0.127 + 0.003 * string) * scale;
  const pickup = 0.194 * scale;
  const stiffness =
    [0.00008, 0.000058, 0.000038, 0.000045, 0.000029, 0.000023][string] *
    scale ** 2;
  // The modes end below 8 kHz. Solve at half rate and interpolate while
  // applying the attack pitch envelope, before adding full-rate pick noise.
  const modes = new Float32Array(length / 2);
  for (let k = 1; k <= 26; k++) {
    const frequency = fundamental * k * Math.sqrt(1 + stiffness * (k * k - 1));
    if (frequency > 7600) break;
    const shape = Math.sin(Math.PI * k * pick) * Math.sin(Math.PI * k * pickup);
    const amplitude =
      (shape + (k === 1 ? 0.065 : 0)) /
      (k ** 1.04 * (1 + (frequency / 2900) ** 2));
    const damping =
      0.57 + 0.02 * k + 0.00018 * frequency + (frequency / 2250) ** 2;
    const r = Math.exp((-2 * damping) / rate);
    const w = (4 * Math.PI * frequency) / rate;
    const a = 2 * r * Math.cos(w),
      b = -r * r;
    const end = Math.min(modes.length, Math.ceil((3 * rate) / damping));
    let previous = 0,
      current = amplitude * Math.sin(w);
    for (let n = 1; n < end; n++) {
      modes[n] += current;
      const next = a * current + b * previous;
      previous = current;
      current = next;
    }
  }
  // Subtle pick grit and a very brief sharp onset as the string relaxes.
  const wave = new Float32Array(length);
  let seed = 501 + string,
    noise = 0,
    slip = 0,
    bend = 0.004,
    attack = 0.69;
  let power = 0;
  for (let n = 0; n < length; n++) {
    slip += bend;
    bend *= 0.99932;
    const time = 0.5 * (n + slip),
      j = Math.floor(time);
    let x =
      j + 1 < modes.length
        ? modes[j] + (modes[j + 1] - modes[j]) * (time - j)
        : 0;
    if (n < 1500) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      noise += 0.42 * (seed / 2 ** 32 - 0.5 - noise);
      x += 0.25 * noise * Math.exp(-n / 240);
    }
    x *= Math.min(1, n / 75) * (1 + attack);
    attack *= 0.99991;
    wave[n] = x;
    power += x * x;
  }
  const gain = Math.sqrt(length / power);
  for (let i = 0; i < length; i++) wave[i] *= gain;
  // Hold a few common tones across successive A/B comparisons.
  if (strings.size >= 16) strings.delete(strings.keys().next().value!);
  strings.set(id, wave);
  return wave;
}

// Low E to high E in standard tuning. -1 is mute and 0 is open.
// Each channel is a 48 kHz mono buffer. All voices sound together.
export function strum(frets: readonly number[]): [Float32Array, Float32Array] {
  if (
    frets.length !== 6 ||
    frets.some((n) => !Number.isInteger(n) || n < -1 || n > 19)
  )
    throw RangeError("Expected six frets from -1 to 19");
  const l = new Float32Array(length),
    r = new Float32Array(length);
  const first = frets.findIndex((f) => f >= 0);
  if (first < 0) return [l, r];
  for (let s = first; s < 6; s++) {
    if (frets[s] === -1) continue;
    const start = Math.round((stroke[s] - stroke[first]) * rate);
    const wave = pluck(s, frets[s]);
    const pan = (s - 2.5) * 0.038;
    const weight = [1.11, 1.04, 0.96, 0.96, 1, 1.06][s];
    for (let i = start; i < length; i++) {
      const x = wave[i - start] * weight;
      l[i] += x * (1 - pan);
      r[i] += x * (1 + pan);
    }
  }
  // Crossed, darkening reflections place the same instrument in both ears.
  // Estimate loudness with a bass rolloff to keep bass-heavy grips audible.
  let left = 0,
    right = 0,
    low = 0,
    power = 0,
    peak = 0;
  // The first sample is zero, so clamping to it also covers the time
  // before the first arrival without indexing outside the typed arrays.
  const delay = (wave: Float32Array, at: number) => wave[Math.max(0, at)];
  for (let i = 0; i < length; i++) {
    if (i >= 733) {
      left +=
        0.27 *
        (0.18 * delay(r, i - 733) -
          0.1 * delay(l, i - 1627) +
          0.08 * delay(r, i - 1297) -
          left);
      right +=
        0.27 *
        (0.17 * delay(l, i - 883) -
          0.11 * delay(r, i - 1801) +
          0.08 * delay(l, i - 1171) -
          right);
    }
    const fade = Math.min(1, (length - 1 - i) / 15360);
    const x = (l[i] = (l[i] + left) * fade);
    const y = (r[i] = (r[i] + right) * fade);
    const mid = 0.5 * (x + y);
    low += 0.012 * (mid - low);
    power += (mid - 0.58 * low) ** 2;
    peak = Math.max(peak, Math.abs(x), Math.abs(y));
  }
  const gain = Math.min(0.73 / peak, 0.074 * Math.sqrt(length / power));
  for (let i = 0; i < length; i++) {
    l[i] *= gain;
    r[i] *= gain;
  }
  return [l, r];
}

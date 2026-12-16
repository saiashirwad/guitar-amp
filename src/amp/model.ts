import { v30 } from "./v30.ts";
import type { Tone } from "./presets.ts";

// RBJ biquads in transposed direct form II.
function filter(
  rate: number,
  type: "high" | "low" | "peak",
  hz: number,
  q: number,
  db = 0,
) {
  const w = (2 * Math.PI * hz) / rate,
    c = Math.cos(w),
    a = Math.sin(w) / (2 * q),
    A = 10 ** (db / 40);
  const peak = type === "peak",
    sign = type === "high" ? 1 : -1;
  const norm = 1 / (1 + a / (peak ? A : 1));
  const b0 = (peak ? 1 + a * A : (1 + sign * c) / 2) * norm;
  const b1 = (peak ? -2 * c : -sign - c) * norm;
  const b2 = peak ? (1 - a * A) * norm : b0;
  const a1 = -2 * c * norm,
    a2 = (1 - a / (peak ? A : 1)) * norm;
  let z1 = 0,
    z2 = 0;
  return (x: number) => {
    const y = b0 * x + z1;
    z1 = b1 * x - a1 * y + z2;
    z2 = b2 * x - a2 * y;
    return y;
  };
}

function reflection(rate: number, ms: number, feedback: number) {
  const line = new Float32Array(Math.round((rate * ms) / 1000));
  let index = 0,
    damped = 0;
  const absorb = 1 - Math.exp((-2 * Math.PI * 2700) / rate);
  return (x: number) => {
    damped += absorb * (line[index] - damped);
    line[index] = x + feedback * damped;
    if (++index === line.length) index = 0;
    return damped;
  };
}

// Two modulation rates shape a darkening, gently saturated repeat.
// The direct path stays sample-synchronous so pick attacks stay intact.
function tape(rate: number, ms: number, feedback: number) {
  const delay = (rate * ms) / 1000;
  const memory = new Float32Array(Math.ceil(delay + 0.005 * rate));
  const alpha = 1 - Math.exp((-2 * Math.PI * 1950) / rate);
  let i = 0,
    t = 0,
    damped = 0;
  return (sample: number) => {
    t += (2 * Math.PI) / rate;
    const pos =
      i +
      memory.length -
      delay +
      rate * (0.00135 * Math.sin(t * 0.39) + 0.00012 * Math.sin(t * 3.17));
    const a = Math.floor(pos),
      fraction = pos - a;
    const read =
      memory[a % memory.length] * (1 - fraction) +
      memory[(a + 1) % memory.length] * fraction;
    damped += alpha * (read - damped);
    memory[i] = Math.tanh(2.5 * (sample + feedback * damped)) * 0.4;
    if (++i === memory.length) i = 0;
    return damped;
  };
}

// Sixth-order Butterworth. The useful guitar band ends well below Nyquist,
// leaving transition width on both sides of the oversampled stages.
function resampler(rate: number) {
  const cutoff = Math.min(13600, rate * 0.31);
  const a = filter(rate * 4, "low", cutoff, 0.51763809);
  const b = filter(rate * 4, "low", cutoff, 0.70710678);
  const c = filter(rate * 4, "low", cutoff, 1.93185165);
  return (x: number) => c(b(a(x)));
}

// Staggered allpass delays scatter the early reflections without adding gain.
function diffuser(rate: number, seconds: number) {
  const line = new Float32Array(Math.round(rate * seconds));
  let i = 0;
  return (x: number) => {
    const out = line[i] - 0.56 * x;
    line[i] = x + 0.56 * out;
    if (++i === line.length) i = 0;
    return out;
  };
}

export function amplifier(rate: number, { knobs: k, voice: v }: Tone) {
  const gain = k.Distortion / 100,
    boost = k.Boost / 100,
    body = k.Thickness / 50 - 1,
    bright = k.Sparkle / 50 - 1;
  const sustain = k.Sustain / 100,
    wet = k.Space / 100;
  const input = filter(
    rate,
    "high",
    v.tight * (1 - 0.24 * body + 0.18 * boost),
    0.7,
  );
  const pedal = filter(rate, "peak", 910, 0.65, boost * 6);
  const drive = 1.2 * 10 ** (gain * 1.55 + boost * 0.52);
  const bias = Math.tanh(v.bias);
  const up = resampler(rate),
    down = resampler(rate);
  const interstage = filter(rate * 4, "low", 6900 - gain * 1500, 0.67);
  const coupling = filter(rate * 4, "high", 32 + 0.22 * v.tight, 0.63);
  const dc = filter(rate, "high", 51, 0.72);
  const chest = filter(rate, "peak", 230, 0.72, body * 9 - boost);
  const mid = filter(rate, "peak", v.focus, 0.87, v.mids + body);
  const edge = filter(rate, "peak", 3380, 0.8, bright * 8 - gain);

  // Voiced approximations of speaker resonance, cone breakup and beaming.
  const stack = v.cabinet === "stack" || v.cabinet === "v30",
    open = v.cabinet === "open";
  const cone = filter(
    rate,
    "peak",
    stack ? 98 : open ? 88 : 112,
    stack ? 1.4 : 1.15,
    (v.cabinet === "v30" ? 9.5 : stack ? 5 : open ? 1 : 3) + 2 * body,
  );
  const dip = filter(rate, "peak", open ? 1650 : stack ? 1880 : 2070, 3, -3);
  const breakup = filter(
    rate,
    "peak",
    stack ? 2850 : open ? 3600 : 2420,
    2.8,
    stack ? 3.7 : 2.2,
  );
  const notch = filter(
    rate,
    "peak",
    stack ? 3950 : open ? 4950 : 3600,
    4,
    -3.5,
  );
  const cutoff = v.cutoff * (1 + 0.19 * bright);
  const roll = filter(rate, "low", cutoff, 0.54),
    air = filter(rate, "low", cutoff, 1.1);
  const captured = v.cabinet === "v30" ? v30(rate) : null;
  // Recover part of the broad mid dip in the on-axis recording.
  const presence = filter(rate, "peak", 1330, 1.35, 4.5);
  const scatter = diffuser(rate, 0.0077),
    spread = diffuser(rate, 0.0121);
  const echo =
    v.echoStyle === "tape"
      ? tape(rate, v.echo, 0.29 + 0.22 * wet)
      : reflection(rate, v.echo, 0.24 + 0.23 * wet);
  const second =
    v.echoStyle === "dual" ? reflection(rate, 0.75 * v.echo, 0.28) : null;
  const fuzzTone = v.fuzz
    ? filter(rate * 4, "low", 3600 + bright * 1100, 0.65)
    : null;
  const wall = reflection(rate, 37, 0.49),
    room = reflection(rate, 53, 0.52);
  const release = Math.exp(-1 / (rate * 0.11));
  // Compare two envelope followers to shape the onset without changing held notes.
  const attackGain = 10 ** ((v.attackDb ?? 0) / 20) - 1;
  const fastRate = 1 - Math.exp(-1 / (rate * 0.001));
  const slowRate = 1 - Math.exp(-1 / (rate * 0.024));
  let fast = 0,
    slow = 0;
  const level =
    (0.42 / Math.sqrt(1 + drive * 0.26)) * 10 ** (v.trimDb / 20 - v.mids / 40);
  let envelope = 0,
    load = 0,
    peak = 0,
    gate = 0;
  const sag = v.sag ?? 0.15;
  const loadRate = 1 - Math.exp(-1 / (rate * 0.055));
  const threshold = v.gateDb === undefined ? 0 : 10 ** (v.gateDb / 20);
  const gateRelease = Math.exp(-1 / (rate * 0.018));
  const smoothing = 1 - Math.exp(-1 / (rate * 0.0006));
  function tube(x: number) {
    let stage = up(x);
    if (fuzzTone) stage = fuzzTone(Math.tanh(stage * (1 + 3 * gain))) * 1.5;
    const pre = interstage(Math.tanh(stage + v.bias) - bias);
    return down(Math.tanh(coupling(pre) * (1 + gain * 1.7)));
  }
  return (sample: number) => {
    const dry = pedal(input(sample));
    envelope = Math.max(Math.abs(dry), envelope * release);
    const compression = 1 + (sustain * 2.6) / (1 + envelope * 18);
    // Upsample by inserting zeros. Filter images before nonlinear processing,
    // then filter the new harmonics before returning to the host rate.
    tube(4 * dry * drive * compression);
    tube(0);
    tube(0);
    const saturated = tube(0);
    load += loadRate * (Math.abs(saturated) - load);
    const power = saturated / (1 + sag * load);
    const eq = edge(mid(chest(dc(power))));
    const resonant = cone(eq);
    const cab = captured
      ? captured(presence(resonant))
      : notch(breakup(dip(resonant)));
    let y = air(roll(cab)) * level;
    // Downward expansion before ambience lets echoes survive a palm mute.
    if (threshold) {
      peak = Math.max(Math.abs(sample), peak * gateRelease);
      const ratio = Math.min(1, peak / threshold);
      gate += smoothing * (ratio * ratio - gate);
      y *= gate;
    }
    if (attackGain) {
      fast += fastRate * (Math.abs(y) - fast);
      slow += slowRate * (Math.abs(y) - slow);
      y *= 1 + (attackGain * Math.max(0, fast - slow)) / (fast + 0.001);
    }
    const repeats = second?.(y);
    const space =
      (repeats === undefined
        ? echo(y) * (v.echoStyle === "tape" ? 0.81 : 0.65)
        : echo(y) * 0.44 + repeats * 0.38) +
      0.32 * spread(scatter(room(y) + wall(y)));
    const output = (y + wet * space) * 1.26;
    const over = Math.abs(output) - 0.4;
    return over <= 0
      ? output
      : Math.sign(output) * (0.4 + 0.5 * Math.tanh(over * 2));
  };
}

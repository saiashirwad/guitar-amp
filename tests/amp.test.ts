import test from "node:test";
import assert from "node:assert/strict";
import { amplifier } from "../src/amp/model.ts";
import { presets, type Tone, type Settings } from "../src/amp/presets.ts";

function preset(name: string) {
  const tone = presets.find((t) => t.name === name);
  assert.ok(tone, name);
  return tone;
}
const govan = preset("Guthrie Govan Lead");
const johnson = preset("Eric Johnson Lead");
const clean = preset("Glass Clean");
function tweak(knobs: Partial<Settings>, base = govan) {
  return { ...base, knobs: { ...base.knobs, ...knobs } };
}
function rms(x: Float32Array) {
  return Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
}
function signal(t: Tone, hz = 220, level = 0.04) {
  const amp = amplifier(48000, tweak({ Space: 0 }, t));
  return Float32Array.from({ length: 9600 }, (_, i) =>
    amp(level * Math.sin((i * hz * Math.PI) / 24000)),
  ).slice(4800);
}
function distortion(t: Tone, level = 0.04) {
  const x = signal(t, 220, level);
  let re = 0,
    im = 0;
  x.forEach((v, i) => {
    const phase = (i * 220 * Math.PI) / 24000;
    re += v * Math.cos(phase);
    im += v * Math.sin(phase);
  });
  const fundamental = (2 * (re * re + im * im)) / x.length ** 2;
  return Math.sqrt(Math.max(0, rms(x) ** 2 / fundamental - 1));
}
function balance(t: Tone, hz: number) {
  return rms(signal(t, hz, 0.002)) / rms(signal(t, 1000, 0.002));
}
test("Govan cleans up when picking 12 dB quieter", () => {
  assert.ok(distortion(govan, 0.04) > distortion(govan, 0.01) * 1.5);
  assert.ok(distortion(govan) > distortion(clean) * 3);
});
test("Johnson is darker with more delayed energy", () => {
  assert.ok(balance(johnson, 3800) < balance(govan, 3800) * 0.6);
  assert.ok(tail(johnson) > tail(govan));
});
test("drive and boost increase harmonic distortion", () => {
  for (const key of ["Distortion", "Boost"]) {
    assert.ok(
      distortion(tweak({ [key]: 90 })) > distortion(tweak({ [key]: 10 })),
    );
  }
});
test("sparkle and thickness emphasize treble and low mids respectively", () => {
  for (const [key, f] of [
    ["Sparkle", 3500],
    ["Thickness", 220],
  ] as const) {
    assert.ok(
      balance(tweak({ [key]: 90 }), f) > balance(tweak({ [key]: 10 }), f) * 2,
    );
  }
});
function tail(t: Tone) {
  const a = amplifier(48000, t);
  const out = Float32Array.from({ length: 48000 }, (_, i) =>
    a(i < 4800 ? 0.05 * Math.sin(0.1 * i) : 0),
  );
  return rms(out.slice(9600)) / rms(out.slice(0, 4800));
}
test("Space adds a tail and Sustain raises fading notes relative to loud ones", () => {
  assert.ok(tail(tweak({ Space: 0 })) < 1e-8);
  assert.ok(tail(tweak({ Space: 100 })) > 2 * tail(tweak({ Space: 40 })));
  const echo = amplifier(48000, tweak({ Space: 100 }));
  const burst = Float32Array.from({ length: 24000 }, (_, i) =>
    echo(i < 4800 ? 0.05 * Math.sin(0.1 * i) : 0),
  );
  const arrival = 48 * govan.voice.echo;
  assert.ok(
    rms(burst.slice(arrival, arrival + 4800)) > 0.4 * rms(burst.slice(0, 4800)),
  );
  const ratio = (t: Tone) =>
    rms(signal(t, 330, 0.003)) / rms(signal(t, 330, 0.1));
  assert.ok(
    ratio(tweak({ Sustain: 100 })) > ratio(tweak({ Sustain: 0 })) * 1.4,
  );
});
// Deterministic string modes vary with pick position and harmonic damping.
function pluck(seconds: number) {
  let y = 0;
  for (let n = 1; n <= 18; n++) {
    y +=
      (Math.sin(0.19 * Math.PI * n) *
        Math.sin(2 * Math.PI * 196 * n * seconds) *
        Math.exp(-seconds * (2 + n * 0.7))) /
      n;
  }
  return y;
}
for (const rate of [44100, 48000, 96000])
  test("all presets respond, stay bounded and decay at " + rate, () => {
    const dry = Float32Array.from({ length: rate / 2 }, (_, i) =>
      pluck(i / rate),
    );
    for (const tone of presets) {
      const amp = amplifier(rate, tone);
      const out = Float32Array.from({ length: rate * 4 }, (_, i) =>
        amp(dry[i] ?? 0),
      );
      assert.ok(out.every((y) => Number.isFinite(y) && Math.abs(y) <= 0.901));
      assert.ok(rms(out.slice(0, rate / 2)) > 0.01);
      assert.ok(rms(out.slice(-rate / 4)) < 0.0001);
    }
  });

test("Asato breaks up on hard attacks and has more ambience than Abasi", () => {
  const asato = preset("Mateus Asato Clean");
  assert.ok(distortion(asato, 0.16) > distortion(asato, 0.02) * 3);
  assert.ok(tail(asato) > tail(preset("Tosin Abasi Thump")) * 3);
});
test("Abasi emphasizes the onset while Holdsworth smooths it", () => {
  function onset(t: Tone) {
    const amp = amplifier(48000, tweak({ Space: 0 }, t));
    const note = Float32Array.from({ length: 9600 }, (_, i) =>
      amp(0.04 * Math.sin((i * Math.PI) / 60)),
    );
    return rms(note.slice(120, 600)) / rms(note.slice(-1200));
  }
  const abasi = preset("Tosin Abasi Thump"),
    allan = preset("Allan Holdsworth Lead");
  const neutral = (t: Tone) =>
    onset({ ...t, voice: { ...t.voice, attackDb: 0 } });
  assert.ok(onset(abasi) > 1.3 * neutral(abasi));
  assert.ok(onset(allan) < 0.8 * neutral(allan));
  assert.ok(balance(allan, 3800) < balance(abasi, 3800) * 0.4);
});

test("tight palm mutes suppress noise while preserving accented notes", () => {
  const djent = preset("Modern Djent");
  const ungated = { ...djent, voice: { ...djent.voice, gateDb: undefined } };
  for (const level of [0.0001, 0.04]) {
    const ratio =
      rms(signal(djent, 330, level)) / rms(signal(ungated, 330, level));
    assert.ok(level < 0.001 ? ratio < 0.02 : ratio > 0.95);
  }
  assert.ok(balance(djent, 100) < 0.5 * balance(preset("Gojira Rhythm"), 100));
  assert.ok(
    balance(preset("Hetfield Thrash"), 1500) >
      balance(preset("Hetfield Thrash"), 750),
  );
});

test("lead voicings keep distinct low end, sustain and echoes", () => {
  const john = preset("Petrucci Lead"),
    david = preset("Gilmour Lead");
  const dynamics = (t: Tone) =>
    rms(signal(t, 300, 0.1)) / rms(signal(t, 300, 0.01));
  assert.ok(dynamics(john) < dynamics(clean) * 0.5);
  assert.ok(balance(david, 100) > 2 * balance(john, 100));
  assert.ok(tail(david) > tail(john));
});

test("cabinet treble rolloff and folded harmonics on the high-gain voices", () => {
  // A 3.7 kHz sine at 48 kHz folds harmonics 12, 13, 14 to 3600, 100, 3800 Hz.
  for (const tone of presets.filter((t) => t.knobs.Distortion >= 60)) {
    assert.ok(balance(tone, 8000) < 0.15, tone.name);
    const x = signal(tone, 3700, 0.12);
    function power(hz: number) {
      let re = 0,
        im = 0;
      x.forEach((y, i) => {
        const w = (i * hz * Math.PI) / 24000;
        re += y * Math.cos(w);
        im += y * Math.sin(w);
      });
      return re * re + im * im;
    }
    assert.ok(
      (power(3600) + power(100) + power(3800)) / power(3700) < 1e-5,
      tone.name,
    );
  }
});

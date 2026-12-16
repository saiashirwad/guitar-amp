import { bowedVoice, loadBows, type Bowed } from "./bowed.ts";
type Note = { midi: number; velocity: number; attack?: boolean };
type Layer = {
  wave: OscillatorType;
  ratio: number;
  level: number;
  /** Seconds for this partial to decay to 1/e of its peak. */
  decay?: number;
  cents?: number;
  fm?: { ratio: number; index: number; decay: number };
};
type Patch = {
  name: string;
  trim: number;
  attack: number;
  release: number;
  layers: Layer[];
  /** Low-pass cutoff as a multiple of the fundamental, with optional starting ratio. */
  cutoff?: number;
  opening?: number;
  resonance?: number;
};

function sine(ratio: number, level: number, decay?: number): Layer {
  return { wave: "sine", ratio, level, decay };
}

const patches: Patch[] = [
  {
    name: "Electric Piano",
    trim: 0.73,
    attack: 0.004,
    release: 0.18,
    // A decaying, slightly stretched tine above a warmer sustained tone.
    layers: [
      sine(1, 0.91, 1.35),
      sine(2.003, 0.32, 0.52),
      sine(3, 0.12, 0.24),
      sine(6.97, 0.26, 0.065),
    ],
  },
  {
    name: "Glass Bells",
    trim: 0.76,
    attack: 0.003,
    release: 1.15,
    layers: [
      sine(1, 0.72, 1.8),
      sine(1.004, 0.26, 1.55),
      sine(2.76, 0.32, 0.61),
      sine(5.4, 0.24, 0.28),
      sine(8.93, 0.13, 0.074),
    ],
  },
  {
    name: "Analog Pad",
    trim: 1,
    attack: 0.085,
    release: 0.72,
    cutoff: 4.5,

    layers: [
      { wave: "sawtooth", ratio: 1, level: 0.55, cents: -8 },
      { wave: "sawtooth", ratio: 1, level: 0.55, cents: 8 },
      sine(0.5, 0.35),
    ],
  },
  {
    name: "Organ",
    trim: 0.53,
    attack: 0.006,
    release: 0.065,

    layers: [
      sine(0.5, 0.39),
      sine(1, 0.63),
      sine(1.5, 0.24),
      sine(2, 0.23),
      sine(3, 0.3, 0.12),
      sine(4, 0.11),
    ],
  },
  {
    name: "Strings",
    trim: 1.1,
    attack: 0.032,
    release: 0.41,
    cutoff: 9,

    layers: [
      { wave: "sawtooth", ratio: 1, level: 0.43, cents: -5 },
      { wave: "sawtooth", ratio: 1, level: 0.45, cents: 6 },
      { wave: "sawtooth", ratio: 2, level: 0.24, cents: -11 },
      sine(1, 0.2),
    ],
  },
  {
    name: "Synth Bass",
    trim: 0.6,
    attack: 0.005,
    release: 0.087,
    cutoff: 1.7,
    opening: 13,
    resonance: 3,
    layers: [
      { wave: "sawtooth", ratio: 0.5, level: 0.57 },
      sine(0.5, 0.65),
      sine(1, 0.16, 0.23),
    ],
  },
  {
    name: "Pluck",
    trim: 1,
    attack: 0.002,
    release: 0.23,
    cutoff: 3,
    opening: 16,
    resonance: 5,
    layers: [
      { wave: "triangle", ratio: 1, level: 0.74, decay: 0.49 },
      { wave: "sawtooth", ratio: 1, level: 0.52, decay: 0.18, cents: 4 },
      sine(2, 0.21, 0.29),
    ],
  },
  {
    name: "Synth Lead",
    trim: 0.78,
    attack: 0.005,
    release: 0.13,
    cutoff: 6,
    opening: 13,
    resonance: 2,

    layers: [
      { wave: "square", ratio: 1, level: 0.45 },
      { wave: "sawtooth", ratio: 1, level: 0.44, cents: 7 },
      sine(2, 0.16),
    ],
  },
  {
    name: "Velvet Lead",
    trim: 0.65,
    attack: 0.008,
    release: 0.19,
    cutoff: 2.8,
    opening: 5,
    resonance: 1,

    layers: [
      { wave: "triangle", ratio: 1, level: 0.75, cents: -4 },
      { wave: "triangle", ratio: 1, level: 0.48, cents: 5 },
      sine(0.5, 0.23),
      sine(2, 0.16, 0.1),
    ],
  },
  {
    name: "FM Bass",
    trim: 0.77,
    attack: 0.003,
    release: 0.09,
    layers: [
      {
        wave: "sine",
        ratio: 0.5,
        level: 0.85,
        fm: { ratio: 2, index: 2.4, decay: 0.094 },
      },
      sine(1, 0.29, 0.25),
      sine(0.5, 0.19),
    ],
  },
  {
    name: "Marimba",
    trim: 0.89,
    attack: 0.002,
    release: 0.17,
    layers: [sine(1, 1.1, 0.32), sine(4, 0.46, 0.069), sine(9.96, 0.2, 0.023)],
  },
  {
    name: "Flute",
    trim: 0.65,
    attack: 0.012,
    release: 0.105,

    layers: [sine(1, 0.82), sine(2, 0.17), sine(3, 0.089), sine(4, 0.051, 0.2)],
  },
];
const bows: Bowed[] = ["Violin", "Cello"];
export const instruments: string[] = [...bows, ...patches.map((p) => p.name)];

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const strength = (velocity: number) =>
  0.19 * Math.min(1, Math.max(0, velocity)) ** 0.84;

function voice(
  ctx: AudioContext,
  destination: AudioNode,
  patch: Patch,
  note: Note,
  onEnd: () => void,
) {
  const start = ctx.currentTime;
  const level = ctx.createGain();
  const gate = ctx.createGain();
  level.gain.value = strength(note.velocity);
  level.connect(gate).connect(destination);

  const filter = patch.cutoff ? ctx.createBiquadFilter() : null;
  const cutoff = (pitch: number, ratio = patch.cutoff!) =>
    Math.min(14000, ctx.sampleRate * 0.44, hz(pitch) * ratio);
  if (filter) {
    filter.Q.value = patch.resonance ?? -2;
    filter.frequency.value = cutoff(note.midi, patch.opening);
    filter.frequency.setTargetAtTime(cutoff(note.midi), start, 0.065);
    filter.connect(level);
  }
  const oscillators: OscillatorNode[] = [];
  const modulators: { osc: OscillatorNode; ratio: number }[] = [];
  for (const layer of patch.layers) {
    const osc = ctx.createOscillator();
    osc.type = layer.wave;
    osc.frequency.value = hz(note.midi) * layer.ratio;
    osc.detune.value = layer.cents ?? 0;

    if (layer.fm) {
      const mod = ctx.createOscillator();
      const ratio = layer.ratio * layer.fm.ratio;
      mod.frequency.value = hz(note.midi) * ratio;
      const amount = ctx.createGain();
      amount.gain.setValueAtTime(
        mod.frequency.value * layer.fm.index * note.velocity,
        start,
      );
      amount.gain.setTargetAtTime(0, start, layer.fm.decay);
      mod.connect(amount).connect(osc.frequency);
      mod.start(start);
      modulators.push({ osc: mod, ratio });
    }
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(
      patch.trim * layer.level,
      start + patch.attack,
    );
    if (layer.decay)
      gain.gain.setTargetAtTime(0, start + patch.attack, layer.decay);
    osc.connect(gain).connect(filter ?? level);
    osc.start(start);
    oscillators.push(osc);
  }
  oscillators[0].onended = () => {
    gate.disconnect();
    onEnd();
  };

  return {
    midi: note.midi,
    velocity: note.velocity,
    update(next: Note) {
      const now = ctx.currentTime;
      if (this.midi !== next.midi) {
        oscillators.forEach((osc, i) =>
          osc.frequency.setTargetAtTime(
            hz(next.midi) * patch.layers[i].ratio,
            now,
            0.003,
          ),
        );
        for (const mod of modulators)
          mod.osc.frequency.setTargetAtTime(
            hz(next.midi) * mod.ratio,
            now,
            0.003,
          );
        filter?.frequency.setTargetAtTime(cutoff(next.midi), now, 0.006);
      }
      this.midi = next.midi;
      if (next.velocity !== this.velocity) {
        // Preserve pick accents while smoothing small changes during a decay.
        level.gain.setTargetAtTime(
          strength(next.velocity),
          now,
          next.velocity > this.velocity ? 0.005 : 0.021,
        );
        this.velocity = next.velocity;
      }
    },
    release(immediate = false) {
      const now = ctx.currentTime;
      const duration = immediate ? 0.019 : patch.release;
      gate.gain.setTargetAtTime(0, now, duration / 6);
      for (const osc of oscillators) osc.stop(now + duration);
      for (const mod of modulators) mod.osc.stop(now + duration);
    },
  };
}

type Voice = ReturnType<typeof voice>;
export class Bank {
  private context: AudioContext;
  private destination: AudioNode;
  private index = 0;
  private samples?: AudioBuffer;
  private loading: Promise<void>;
  private current: Note[] = [];
  private held: Voice[] = [];
  private sounding = new Set<Voice>();
  constructor(context: AudioContext, destination: AudioNode) {
    this.context = context;
    this.destination = destination;
    this.loading = loadBows(context)
      .then((buffer) => {
        this.samples = buffer;
        if (bows[this.index]) {
          const held = this.current;
          this.stop();
          this.update(held);
        }
      })
      .catch((error) => {
        console.warn("Unable to decode bowed strings", error);
      });
  }
  ready() {
    return this.loading;
  }
  select(index: number) {
    if (!instruments[index] || index === this.index) return;
    const held = this.current;
    this.stop();
    this.index = index;
    this.update(held);
  }
  stop() {
    for (const v of this.sounding) v.release(true);
    this.sounding.clear();
    this.current = [];
    this.held = [];
  }
  update(notes: Note[], snap = false) {
    this.current = notes;
    const incoming = notes
      .filter(
        (n) =>
          Number.isFinite(n.midi) &&
          n.midi >= 0 &&
          n.midi <= 127 &&
          Number.isFinite(n.velocity) &&
          n.velocity > 0,
      )
      .slice(0, 12);
    // Claim stationary voices first so a moving string can't steal a held chord tone.
    const free = new Set(this.held);
    const matches = new Map<Note, Voice>();
    const repeated = new Set<Note>();
    const pairs = incoming.flatMap((n) =>
      this.held.map((v) => ({ n, v, d: Math.abs(v.midi - n.midi) })),
    );
    pairs.sort((a, b) => a.d - b.d);
    for (const { n, v, d } of pairs) {
      if (d > (snap ? 0.001 : 1.35)) break;
      if (!free.has(v) || matches.has(n) || repeated.has(n)) continue;
      // Crossfade the same string on a fresh pick, even if the note is unchanged.
      // Untagged sources still get a velocity-based reattack after a clear decay.
      if (
        n.attack ??
        (n.velocity - v.velocity > 0.24 && n.velocity > 2 * v.velocity)
      ) {
        v.release(true);
        free.delete(v);
        repeated.add(n);
        continue;
      }
      matches.set(n, v);
      free.delete(v);
    }
    for (const v of free) v.release();
    // Bound the number of fading voices if a noisy input keeps changing notes.
    for (const v of this.sounding) {
      if (this.sounding.size + incoming.length - matches.size <= 24) break;
      if (!free.has(v) && this.held.includes(v)) continue;
      v.release(true);
      this.sounding.delete(v);
    }
    this.held = incoming.map((n) => {
      const existing = matches.get(n);
      if (existing) {
        existing.update(n);
        return existing;
      }
      const ended = () => {
        this.sounding.delete(v);
      };
      const instrument = bows[this.index];
      const v: Voice =
        instrument && this.samples
          ? bowedVoice(
              this.context,
              this.destination,
              this.samples,
              instrument,
              n,
              ended,
            )
          : voice(
              this.context,
              this.destination,
              patches[this.index - bows.length] ??
                patches.find((p) => p.name === "Strings")!,
              n,
              ended,
            );
      this.sounding.add(v);
      return v;
    });
  }
}

import strings from "./strings.mp3?inline";

// VSCO 2 CE, CC0. See docs/strings.md for provenance and pack layout.
const violin = [55, 57, 60, 64, 67, 69, 72, 76, 79, 81, 84, 88, 91, 93, 96];
const cello = [36, 40, 43, 47, 50, 53, 57, 60, 64, 67, 71, 74, 77];
export type Bowed = "Violin" | "Cello";

type Note = { midi: number; velocity: number };

export async function loadBows(context: AudioContext) {
  const encoded = await fetch(strings);
  return context.decodeAudioData(await encoded.arrayBuffer());
}

export function bowedVoice(
  ctx: AudioContext,
  dest: AudioNode,
  buffer: AudioBuffer,
  instrument: Bowed,
  note: Note,
  onEnd: () => void,
) {
  const now = ctx.currentTime;
  const keys = instrument === "Violin" ? violin : cello;
  const root = keys.reduce((a, b) =>
    Math.abs(b - note.midi) < Math.abs(a - note.midi) ? b : a,
  );
  const index =
    (instrument === "Cello" ? violin.length : 0) + keys.indexOf(root);
  const speed = (pitch: number) => 2 ** ((pitch - root) / 12);
  const gate = ctx.createGain();
  gate.gain.setValueAtTime(0, now);
  gate.gain.linearRampToValueAtTime(
    1,
    now + 0.004 + 0.006 * (1 - Math.min(1, note.velocity)),
  );
  const release = ctx.createGain();
  gate.connect(release).connect(dest);
  // The two dynamic layers use independent recordings. Blend at equal power.
  const layers = [0, 1].map((i) => {
    const offset = (2 * index + i) * 2.5;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = offset + 0.68;
    source.loopEnd = offset + 2.4;
    source.playbackRate.value = speed(note.midi);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(gate);
    // Measured onset of these packed recordings is 8–24 ms. Start near
    // the first bow transient so transposing down doesn't stretch the lead-in.
    source.start(now, offset + 0.018);
    return { source, gain };
  });
  layers[0].source.onended = () => {
    release.disconnect();
    onEnd();
  };
  function dynamics(velocity: number, previous?: number) {
    const v = Math.min(velocity, 1);
    const angle = (Math.max(0, Math.min(1, (v - 0.22) / 0.65)) * Math.PI) / 2;
    for (const [i, layer] of layers.entries()) {
      const target = 0.83 * v ** 0.8 * (i ? Math.sin(angle) : Math.cos(angle));
      if (previous === undefined) layer.gain.gain.value = target;
      else
        layer.gain.gain.setTargetAtTime(
          target,
          ctx.currentTime,
          velocity > previous ? 0.009 : 0.024,
        );
    }
  }
  dynamics(note.velocity);
  return {
    midi: note.midi,
    velocity: note.velocity,
    update(next: Note) {
      if (next.midi !== this.midi) {
        for (const { source } of layers)
          source.playbackRate.setTargetAtTime(
            speed(next.midi),
            ctx.currentTime,
            0.003,
          );
      }
      if (next.velocity !== this.velocity)
        dynamics(next.velocity, this.velocity);
      this.midi = next.midi;
      this.velocity = next.velocity;
    },
    release(immediate = false) {
      const duration = immediate
        ? 0.019
        : instrument === "Violin"
          ? 0.195
          : 0.245;
      release.gain.setTargetAtTime(0, ctx.currentTime, duration / 6);
      for (const { source } of layers) source.stop(ctx.currentTime + duration);
    },
  };
}

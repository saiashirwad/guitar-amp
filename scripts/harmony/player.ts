import { rate } from "../ear/listen.ts";
import { strum } from "./sound.ts";
import { type Chord, strings } from "./voicings.ts";

export type Hit = { frets: number[]; target: HTMLElement };
// A run is one cancellable, sample-timed sequence. Render the next grips before
// scheduling them so UI animation never has to trigger a strum.
export class Player {
  private ctx?: AudioContext;
  private bus?: GainNode;
  private active?: HTMLElement;
  private cache = new Map<string, AudioBuffer>();
  private run = 0;
  private frame = 0;
  onStop = () => {};
  stop() {
    ++this.run;
    cancelAnimationFrame(this.frame);
    if (this.bus && this.ctx) {
      const bus = this.bus;
      bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.006);
      this.source?.stop(this.ctx.currentTime + 0.06);
      this.source = undefined;
      window.setTimeout(() => bus.disconnect(), 70);
    }
    this.bus = undefined;
    this.active?.classList.remove("sounding");
    this.active = undefined;
    this.onStop();
  }
  // Unlock the output during the microphone button gesture. Some browsers
  // require this before the asynchronous result can be auditioned.
  async unlock() {
    const ctx = (this.ctx ??= new AudioContext());
    await ctx.resume();
    return ctx;
  }
  async play(hits: Hit[], step: number, repeat = false) {
    this.stop();
    const token = this.run;
    const ctx = await this.unlock();
    if (token !== this.run) return;
    const buffers = hits.map(({ frets }) => {
      const id = frets.join(",");
      let buf = this.cache.get(id);
      if (!buf) {
        const sound = strum(frets);
        buf = ctx.createBuffer(2, sound[0].length, rate);
        sound.forEach((ch, i) => buf!.getChannelData(i).set(ch));
        if (this.cache.size >= 16)
          this.cache.delete(this.cache.keys().next().value!);
        this.cache.set(id, buf);
      }
      return buf;
    });
    const frames = Math.round(step * rate);
    const tail = buffers.at(-1)!.length;
    const size = repeat
      ? frames * hits.length
      : frames * (hits.length - 1) + tail;
    const phrase = ctx.createBuffer(2, size, rate);
    for (let side = 0; side < 2; side++) {
      const out = phrase.getChannelData(side);
      buffers.forEach((buf, i) => {
        const src = buf.getChannelData(side);
        const limit =
          !repeat && i === buffers.length - 1 ? tail : Math.min(frames, tail);
        for (let j = 0; j < limit; j++) {
          out[frames * i + j] = src[j] * Math.min(1, (limit - j) / 4500);
        }
      });
    }
    const bus = (this.bus = ctx.createGain()),
      node = ctx.createBufferSource();
    bus.gain.value = 0.82;
    node.buffer = phrase;
    node.loop = repeat;
    node.connect(bus).connect(ctx.destination);
    const start = ctx.currentTime;
    node.start();
    node.onended = () => {
      if (this.run === token) this.stop();
    };
    const update = () => {
      if (token !== this.run) return;
      const i = Math.floor(((ctx.currentTime - start) * rate) / frames);
      const el =
        hits[repeat ? i % hits.length : Math.min(i, hits.length - 1)].target;
      if (el !== this.active) {
        this.active?.classList.remove("sounding");
        this.active = el;
        el.classList.add("sounding");
      }
      this.frame = requestAnimationFrame(update);
    };
    update();
    this.source = node;
  }
  private source?: AudioBufferSourceNode;
}

export function single(chord: Chord, key: number) {
  return chord.frets.map((n, i) => (strings[i] + n === key ? n : -1));
}

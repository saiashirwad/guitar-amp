// Stereo room with independent reflections and a short predelay. Keep the
// direct path free of delay so the note speaks as soon as it's detected.
export class Room {
  readonly input: BiquadFilterNode;
  private wet: GainNode;
  constructor(ctx: AudioContext, destination: AudioNode) {
    this.input = ctx.createBiquadFilter();
    this.input.type = "highshelf";
    this.input.frequency.value = 1900;
    this.input.connect(destination);
    const ir = ctx.createBuffer(
      2,
      Math.floor(ctx.sampleRate * 1.9),
      ctx.sampleRate,
    );
    for (let ch = 0; ch < 2; ch++) {
      const samples = ir.getChannelData(ch);
      let color = 0;
      for (
        let i = Math.round(ctx.sampleRate * 0.022);
        i < samples.length;
        i++
      ) {
        color += 0.45 * (Math.random() * 2 - 1 - color);
        samples[i] = color * Math.exp((-3.7 * i) / ctx.sampleRate);
      }
    }
    const convolution = ctx.createConvolver();
    convolution.buffer = ir;
    this.wet = ctx.createGain();
    this.input.connect(convolution).connect(this.wet).connect(destination);
  }
  set(tone: number, room: number) {
    const now = this.input.context.currentTime;
    this.input.gain.setTargetAtTime((tone - 0.5) * 20, now, 0.015);
    this.wet.gain.setTargetAtTime(room * 1.6, now, 0.02);
  }
}

import type { Tone } from "./presets.ts";

import { MidiEngine } from "../midi/engine.ts";
import { gain, type Guitar } from "../midi/touch.ts";
import { createAmpNode } from "./node.ts";
export class Rig {
  onSettings = () => {};
  onLive = (_live: boolean) => {};
  onCapture = (_message: import("../sessions/take.ts").Block) => {};
  get clock() {
    return this.context!;
  }
  capture(id: number) {
    this.amp?.port.postMessage({ capture: id });
  }
  onPeak: (
    peak: number,
    samples: Float32Array | undefined,
    rate: number,
  ) => void = () => {};
  get connected() {
    return !!this.stream;
  }
  configure(guitar: Guitar) {
    this.midi.guitar = { ...guitar };
    this.onSettings();
    this.amp?.port.postMessage({ gain: this.connected ? gain(guitar) : 1 });
  }
  monitor(enable: boolean, calibrate = false) {
    this.amp?.port.postMessage({ monitor: enable, calibrate });
  }
  readonly midi = new MidiEngine();
  private input?: GainNode;
  private guitar?: GainNode;
  private midiEnabled = false;
  private context?: AudioContext;
  private amp?: AudioWorkletNode;
  private output?: GainNode;
  private stream?: MediaStream;
  private source?: AudioNode;
  private loop?: AudioBufferSourceNode;
  private ready?: Promise<void>;
  private dry = false;
  volume = 0.55;
  meter?: AnalyserNode;
  tone: Tone;
  constructor(tone: Tone) {
    this.tone = tone;
  }
  async start() {
    const ctx = (this.context ??= new AudioContext({
      latencyHint: 0,
    }));
    const resumed = ctx.resume();
    this.ready ??= createAmpNode(ctx, this.tone, this.dry)
      .then((node) => {
        this.amp = node;
        this.setTone(this.tone);
        this.setDry(this.dry);
        this.output = ctx.createGain();
        this.output.gain.value = this.volume;
        this.meter = ctx.createAnalyser();
        this.meter.fftSize = 1024;
        this.input = ctx.createGain();
        this.guitar = ctx.createGain();
        this.guitar.gain.value = this.midiEnabled ? 0 : 1;
        this.midi.init(ctx, this.amp.port, this.meter);
        this.amp.port.onmessage = ({ data }) => {
          if ("capture" in data) return this.onCapture(data);
          if ("peak" in data)
            this.onPeak(data.peak, data.samples, data.sampleRate);
          else this.midi.detect(data);
        };
        this.input
          .connect(this.amp)
          .connect(this.guitar)
          .connect(this.meter)
          .connect(this.output)
          .connect(ctx.destination);
      })
      .catch((e) => {
        this.ready = undefined;
        throw e;
      });
    await Promise.all([resumed, this.ready]);
    return ctx;
  }
  setMidi(enabled: boolean) {
    this.midiEnabled = enabled;
    this.guitar?.gain.setTargetAtTime(
      enabled ? 0 : 1,
      this.context!.currentTime,
      0.006,
    );
    this.midi.enable(enabled);
  }
  setTone(tone: Tone) {
    this.tone = tone;
    this.onSettings();
    this.amp?.port.postMessage({ tone });
  }
  setDry(dry: boolean) {
    this.dry = dry;
    this.amp?.port.postMessage({ dry });
  }
  setVolume(value: number) {
    this.volume = value;
    this.output?.gain.setTargetAtTime(value, this.context!.currentTime, 0.012);
  }
  async demo(data: ArrayBuffer) {
    const ctx = await this.start();
    const buffer = await ctx.decodeAudioData(data.slice(0));
    this.stop();
    const player = (this.loop = ctx.createBufferSource());
    player.buffer = buffer;
    player.loop = true;
    this.amp!.port.postMessage({ inputGain: 0.35, gain: 1 });
    player.connect(this.input!);
    player.start();
    this.midi.source(true);
    return { start: ctx.currentTime, duration: buffer.duration, context: ctx };
  }
  async connect(device: string, channel: number, onEnd: () => void) {
    const ctx = await this.start();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: device ? { exact: device } : undefined,
        echoCancellation: false,
        autoGainControl: false,
        noiseSuppression: false,
        channelCount: { ideal: 2 },
        ...{ latency: { ideal: 0 } },
      },
    });
    this.stop();
    this.amp!.port.postMessage({ inputGain: 1, gain: gain(this.midi.guitar) });
    this.stream = stream;
    const track = stream.getAudioTracks()[0];
    track.onended = onEnd;
    this.source = ctx.createMediaStreamSource(stream);
    const splitter = ctx.createChannelSplitter(2);
    this.source
      .connect(splitter)
      .connect(
        this.input!,
        track.getSettings().channelCount === 1 ? 0 : channel,
      );
    this.midi.source(true);
    this.onLive(true);
    return track.label;
  }
  stop() {
    if (this.connected) this.onLive(false);
    this.midi.source(false);
    this.loop?.stop();
    this.loop?.disconnect();
    this.loop = undefined;
    this.source?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = undefined;
    this.source = undefined;
  }
}

/// <reference types="@types/audioworklet" />
import { Capture } from "../sessions/capture.ts";
import { Listener, type Tracking } from "../midi/listener.ts";
import { amplifier } from "./model.ts";
import type { Tone } from "./presets.ts";

class AmpProcessor extends AudioWorkletProcessor {
  active?: (x: number) => number;
  pending?: Tone;
  next?: (x: number) => number;
  fade = 0;
  inputGain = 1;
  gain = 1;
  gainTarget = 1;
  private kernel?: WebAssembly.Module;
  private listener?: Listener;
  private blockSilence = new Float32Array(128);
  private recorder?: Capture;
  private epoch = 0;
  private idleAfter = 0;
  private monitor = false;
  private calibrationBlock?: Float32Array;
  private peak = 0;
  private measured = 0;
  private analysis?: MessagePort;
  private dryBlock = new Float32Array(512);
  private filled = 0;
  private listen(tracking: Tracking, port?: MessagePort) {
    const { mode, epoch } = tracking;
    this.analysis?.close();
    this.analysis = port;
    this.filled = 0;
    this.epoch = epoch;
    this.listener = mode
      ? new Listener(sampleRate, mode, this.kernel, tracking)
      : undefined;
    // Finish the monitor fade before freeing cycles for MIDI.
    this.idleAfter = Math.round(0.035 * sampleRate);
  }
  dry: boolean;
  mix: number;
  step = 1 / (sampleRate * 0.012);
  constructor(options: AudioWorkletNodeOptions) {
    super();
    const { tone, dry } = options.processorOptions;
    this.kernel = options.processorOptions.kernel;
    if (tone) this.active = amplifier(sampleRate, tone);
    this.dry = dry;
    this.mix = Number(dry);
    this.port.onmessage = ({ data }) => {
      if (data.capture !== undefined) {
        this.recorder?.flush(true);
        this.recorder = data.capture
          ? new Capture(this.port, data.capture, currentFrame)
          : undefined;
      }
      if (data.tracking) this.listen(data.tracking, data.analysis);
      if (data.gain !== undefined) this.gainTarget = data.gain;
      if (data.monitor !== undefined) {
        this.monitor = data.monitor;
        this.calibrationBlock = data.calibrate
          ? new Float32Array(Math.ceil(sampleRate * 0.02) + 128)
          : undefined;
        this.peak = this.measured = 0;
      }
      if (data.tone) this.pending = data.tone;
      if (data.dry !== undefined) this.dry = data.dry;
      if (data.inputGain !== undefined) this.inputGain = data.inputGain;
    };
  }
  process(inputs: Float32Array[][], outputs: Float32Array[][]) {
    if (this.pending && !this.next) {
      this.next = amplifier(sampleRate, this.pending);
      this.pending = undefined;
      this.fade = 0;
    }
    const out = outputs[0][0],
      input = inputs[0]?.[0];
    this.recorder?.push(input, out.length);
    if (this.monitor && input) {
      for (let i = 0; i < input.length; i++)
        this.peak = Math.max(this.peak, Math.abs(input[i]));
      // Calibration needs the unscaled waveform, independent of amp/MIDI mode.
      if (this.calibrationBlock) {
        if (this.measured + input.length > this.calibrationBlock.length) {
          const larger = new Float32Array(this.measured + input.length);
          larger.set(this.calibrationBlock);
          this.calibrationBlock = larger;
        }
        this.calibrationBlock.set(input, this.measured);
      }
      this.measured += input.length;
      if (this.measured >= sampleRate * 0.02) {
        this.port.postMessage({
          peak: this.peak,
          samples: this.calibrationBlock?.subarray(0, this.measured),
          sampleRate,
        });
        this.peak = this.measured = 0;
      }
    }
    if (this.listener) {
      // A graph can lose all channels before its disconnect event arrives.
      // Keep advancing the listener so held notes receive their release.
      if (!input && this.blockSilence.length !== out.length)
        this.blockSilence = new Float32Array(out.length);
      const samples = input ?? this.blockSilence;
      const pitches = this.listener.push(samples, this.gainTarget);
      if (pitches)
        this.port.postMessage({
          pitches,
          epoch: this.epoch,
          frame: currentFrame + samples.length,
        });
      // Deliver audio directly to a worker. Never await its results in the
      // audio thread. The synth always receives its detection first.
      if (this.analysis) {
        const frame = currentFrame + samples.length;
        if (this.filled + samples.length > this.dryBlock.length) {
          this.dryBlock = new Float32Array(Math.max(512, samples.length));
          this.filled = 0;
        }
        this.dryBlock.set(samples, this.filled);
        this.filled += samples.length;
        if (this.filled === this.dryBlock.length) {
          this.analysis.postMessage({ frame, audio: this.dryBlock });
          this.filled = 0;
        }
      }
      if (this.idleAfter <= 0) {
        out.fill(0);
        return true;
      }
      this.idleAfter -= out.length;
    }
    // The MIDI-only input node stays connected to the render graph, with
    // no direct monitoring or amp processing even while tracking starts.
    if (!this.active) {
      out.fill(0);
      return true;
    }
    for (let i = 0; i < out.length; i++) {
      const raw = input?.[i] ?? 0;
      this.gain += (this.gainTarget - this.gain) * 0.003;
      const x = raw * this.inputGain * this.gain;
      let y = this.active(x);
      if (this.next) {
        this.fade += 1 / (sampleRate * 0.018);
        y += (this.next(x) - y) * this.fade;
        if (this.fade >= 1) {
          this.active = this.next;
          this.next = undefined;
        }
      }
      this.mix = this.dry
        ? Math.min(1, this.mix + this.step)
        : Math.max(0, this.mix - this.step);
      out[i] = y * (1 - this.mix) + raw * this.mix;
    }
    return true;
  }
}
registerProcessor("sustain", AmpProcessor);

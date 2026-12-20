/// <reference types="@types/audioworklet" />
import { Capture } from "../sessions/capture.ts";

// This graph has a silent output. Capture only the explicitly selected
// channel, before any gain, analysis or instrument processing.
class InputRecorder extends AudioWorkletProcessor {
  private capture?: Capture;
  private channel = 0;
  private count = 0;
  private elapsed = 0;
  private peaks = [0, 0];
  private limit = sampleRate * 300;

  constructor() {
    super();
    this.port.onmessage = ({ data }) => {
      if (data.stop) this.finish();
      else if (!this.capture && (data.channel === 0 || data.channel === 1)) {
        this.channel = data.channel;
        this.capture = new Capture(this.port, 1, currentFrame);
        this.count = 0;
      }
    };
  }
  private finish() {
    this.capture?.flush(true);
    this.capture = undefined;
  }
  process(inputs: Float32Array[][], outputs: Float32Array[][]) {
    const channels = inputs[0];
    const frames = outputs[0][0].length;
    if (this.capture) {
      const n = Math.min(this.limit - this.count, frames);
      const input = channels[this.channel];
      if (!input) {
        this.port.postMessage({ interrupted: true });
        this.finish();
      } else {
        this.capture.push(input, n);
        this.count += n;
        if (this.count === this.limit) this.finish();
      }
    }
    for (let ch = 0; ch < Math.min(channels.length, 2); ch++) {
      const samples = channels[ch];
      let peak = this.peaks[ch];
      for (let i = 0; i < frames; ++i)
        peak = Math.max(peak, Math.abs(samples[i]));
      this.peaks[ch] = peak;
    }
    this.elapsed += frames;
    if (this.elapsed >= sampleRate / 25) {
      this.port.postMessage({
        peaks: this.peaks,
        count: this.count,
        channels: Math.min(2, channels.length),
      });
      this.peaks.fill(0);
      this.elapsed = 0;
    }
    return true;
  }
}
registerProcessor("record-input", InputRecorder);

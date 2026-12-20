import worklet from "./processor.ts?worker&url";
import type { Block } from "../sessions/take.ts";
import { Clip } from "./clip.ts";

type Meter = { peaks: number[]; count: number; channels: number };
type Events = {
  meter: (reading: Meter) => void;
  finish: (clip: Clip, interrupted: boolean) => void;
  closed: (message: string) => void;
};

function openDevice(id: string) {
  return navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: id ? { exact: id } : undefined,
      echoCancellation: false,
      autoGainControl: false,
      noiseSuppression: false,
      channelCount: { ideal: 2 },
    },
  });
}

export class Input {
  private context?: AudioContext;
  private node?: AudioWorkletNode;
  private stream?: MediaStream;
  private parts: Float32Array<ArrayBuffer>[] = [];
  private channel?: number;
  private events: Events;
  private interrupted = false;
  private settings: MediaTrackSettings = {};
  private timeout?: number;
  constructor(events: Events) {
    this.events = events;
  }
  get rate() {
    return this.context!.sampleRate;
  }
  async open(id: string) {
    let stream = (this.stream = await openDevice(id));
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter(
      (d) => d.kind === "audioinput",
    );
    const preferred =
      !id &&
      devices.find(
        (d) =>
          /\b(nux|mighty air)\b/i.test(d.label) && d.deviceId !== "default",
      );
    if (
      preferred &&
      preferred.deviceId !== stream.getAudioTracks()[0].getSettings().deviceId
    ) {
      this.stopStream();
      stream = this.stream = await openDevice(preferred.deviceId);
    }
    const track = stream.getAudioTracks()[0];
    this.settings = track.getSettings();
    // Prefer the track rate over the speakers' rate. They often differ for
    // USB inputs. Keep the actual capture rate in both WAV and session metadata.
    try {
      this.context = new AudioContext({ sampleRate: this.settings.sampleRate });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "NotSupportedError"))
        throw e;
      this.context = new AudioContext();
    }
    await this.context.resume();
    await this.context.audioWorklet.addModule(worklet);
    const node = (this.node = new AudioWorkletNode(
      this.context,
      "record-input",
      {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        channelCountMode: "max",
        channelInterpretation: "discrete",
      },
    ));
    this.context
      .createMediaStreamSource(stream)
      .connect(node)
      .connect(this.context.destination);
    node.port.onmessage = ({
      data,
    }: {
      data: Block | Meter | { interrupted: true };
    }) => {
      if ("interrupted" in data) {
        this.interrupted = true;
        return;
      }
      if ("peaks" in data) {
        this.events.meter(data);
        return;
      }
      if ("buffer" in data && this.channel !== undefined) {
        if (data.length)
          this.parts.push(new Float32Array(data.buffer, 0, data.length));
        if (data.done) this.complete();
      }
    };
    track.onended = () => this.lost("Input disconnected.");
    node.onprocessorerror = () => this.lost("Input interrupted.");
    if (track.readyState === "ended") throw Error("Input disconnected.");
    return {
      devices,
      selected: this.settings.deviceId ?? id,
      label: track.label,
      settings: this.settings,
    };
  }
  record(channel: number) {
    this.channel = channel;
    this.node!.port.postMessage({ channel });
  }
  stop() {
    this.node!.port.postMessage({ stop: true });
    // A disconnected device or suspended graph can stop delivering messages.
    this.timeout = window.setTimeout(() => {
      this.interrupted = true;
      this.complete();
    }, 1500);
  }
  private lost(message: string) {
    if (this.channel !== undefined) {
      this.interrupted = true;
      this.stop();
    } else {
      this.close();
      this.events.closed(message);
    }
  }
  private complete() {
    const channel = this.channel;
    if (channel === undefined) return;
    this.channel = undefined;
    this.close();
    if (!this.parts.length)
      this.events.closed("No audio captured. Check the input and try again.");
    else
      this.events.finish(
        new Clip(this.parts, this.rate, channel, this.settings),
        this.interrupted,
      );
    this.parts = [];
  }
  private stopStream() {
    for (const track of this.stream?.getTracks() ?? []) {
      track.onended = null;
      track.stop();
    }
  }
  close() {
    clearTimeout(this.timeout);
    this.stopStream();
    if (this.node) {
      this.node.port.onmessage = null;
      this.node.onprocessorerror = null;
      this.node.disconnect();
    }
    if (this.context && this.context.state !== "closed")
      void this.context.close();
  }
}

import { Bank } from "./bank.ts";
import { Notes, type PitchMode } from "./notes.ts";
import type { Pitch } from "./tracker.ts";

import { Room } from "./room.ts";
import type { Detection, Tracking } from "./listener.ts";
import FitWorker from "./transcribe-worker.ts?worker&inline";
import { standard, detectorTuning } from "./setup.ts";
import type { Setup } from "./position.ts";
import { LiveFrets, type Fit } from "./live-frets.ts";
import type { Transcription } from "./transcription.ts";
import { defaultGuitar, velocity, type Guitar } from "./touch.ts";
export class MidiEngine {
  guitar = defaultGuitar();
  private analyst?: Worker;
  onSetup = (_guitar: Guitar) => {};
  private frets?: LiveFrets;
  onFrets = (_notes: Transcription) => {};
  onRecordedTab = (_tab: Transcription) => {};
  onAnalysisError = () => {};
  configure(guitar: Guitar) {
    const changed =
      JSON.stringify(this.guitar.setup ?? standard()) !==
      JSON.stringify(guitar.setup ?? standard());
    this.guitar = structuredClone(guitar);
    this.onSetup(this.guitar);
    if (changed) this.restart();
  }
  private epoch = 0;
  private last: Pitch[] = [];
  private message?: MessagePort;
  private context?: AudioContext;
  private publish() {
    const current = this.frets?.current ?? { frame: 0, notes: [] };
    this.onFrets(this.frets?.display ?? current);
    this.onRecordedTab(current);
  }
  detect({ epoch, pitches, frame }: Detection) {
    if (epoch !== this.epoch || !this.context) return;
    // Drop stale messages after a busy main thread instead of replaying a burst.
    if (
      pitches.length &&
      this.context.currentTime - frame / this.context.sampleRate > 0.05
    )
      return;
    const floor = this.guitar.threshold * 0.0035;
    this.last = pitches
      .filter((p) => p.velocity > floor)
      .slice(0, this.solo ? 1 : 8)
      .map((p) => ({
        ...p,
        velocity: velocity(p.velocity, this.guitar.sensitivity),
      }));
    this.render(this.last);
    const pick = this.frets?.update(this.last, frame);
    if (pick) this.analyst?.postMessage(pick);
    this.publish();
    for (const p of this.last) p.attack = false;
  }
  private room?: Room;
  private tone = 0.5;
  private space = 0.22;
  color(tone: number, space: number) {
    this.tone = tone;
    this.space = space;
    this.room?.set(tone, space);
  }
  private single = true;
  onTrackingChange = () => {};
  get solo() {
    return this.single;
  }
  set solo(value: boolean) {
    if (this.single === value) return;
    this.single = value;
    this.onSettings();
    this.restart();
    this.onTrackingChange();
  }
  onDisconnect = () => {};
  private port?: MIDIOutput;
  snapshot() {
    return {
      tracking: this.enabled ? (this.single ? "solo" : "poly") : null,
      instrument: this.instrument,
      mode: this.mode,
      transpose: this.transpose,
      guitar: this.guitar,
    };
  }
  onSettings = () => {};
  onMessage = (_bytes: number[]) => {};
  private readonly notes = new Notes((bytes) => {
    this.onMessage(bytes);
    if (this.port)
      try {
        this.port.send(bytes);
      } catch {
        this.port = undefined;
        this.onDisconnect();
      }
  });

  private bank?: Bank;

  private mode: PitchMode = "bend";
  private transpose = 0;
  private instrument = 0;
  private playing = false;
  private enabled = false;
  init(ctx: AudioContext, message: MessagePort, dest: AudioNode) {
    this.message = message;
    this.context = ctx;
    this.room = new Room(ctx, dest);
    this.color(this.tone, this.space);
    this.bank = new Bank(ctx, this.room.input);
    this.bank.select(this.instrument);
    if (this.enabled) this.render([]);
  }
  setPort(port?: MIDIOutput) {
    this.notes.stop();
    this.port = port;
  }
  select(index: number) {
    this.instrument = index;
    this.onSettings();
    this.bank?.select(index);
    this.render(this.last);
  }
  settings(mode: PitchMode, transpose: number) {
    this.notes.stop();
    this.bank?.stop();
    this.mode = mode;
    this.transpose = transpose;
    this.onSettings();
    this.render(this.last);
  }
  private render(raw: Pitch[]) {
    const played = this.notes.update(raw, this.mode, this.transpose);
    this.bank?.update(played, this.mode === "snap");
  }
  enable(enabled: boolean) {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.onSettings();
    this.restart();
  }
  private demo?: { setup?: Setup };
  source(playing: boolean, demo?: { setup?: Setup }) {
    this.playing = playing;
    this.demo = demo;
    this.restart();
  }
  private restart() {
    this.last = [];
    this.notes.stop();
    this.bank?.stop();
    this.analyst?.terminate();
    this.analyst = undefined;
    this.frets = undefined;
    this.publish();
    const tracking: Tracking = {
      ...detectorTuning(this.guitar.setup ?? standard()),
      epoch: ++this.epoch,
      mode: this.enabled && this.playing ? (this.solo ? "solo" : "poly") : null,
    };
    if (!this.message || !this.context) return;
    const setup = { ...(this.guitar.setup ?? standard()) };
    if (this.demo) {
      // The player's learned string response belongs to their live input.
      // A reference clip can supply its own calibration for a matching tuning.
      const reference = this.demo.setup;
      setup.stiffness =
        reference &&
        setup.capo === reference.capo &&
        String(setup.open) === String(reference.open)
          ? reference.stiffness
          : undefined;
    }
    const rate = this.context.sampleRate;
    if (tracking.mode) this.frets = new LiveFrets(setup, rate, this.solo);
    if (tracking.mode && setup.stiffness) {
      try {
        const worker = (this.analyst = new FitWorker());
        const { port1, port2 } = new MessageChannel();
        worker.onmessage = ({ data }: MessageEvent<Fit>) => {
          if (this.analyst !== worker || !this.context) return;
          if (this.context.currentTime - data.frame / rate > 0.05) return;
          if (this.frets?.refine(data)) this.publish();
        };
        worker.onerror = () => {
          if (this.analyst !== worker) return;
          worker.terminate();
          this.analyst = undefined;
          this.onAnalysisError();
        };
        worker.postMessage({ port: port1, rate, poly: !this.single }, [port1]);
        this.message.postMessage({ tracking, analysis: port2 }, [port2]);
        return;
      } catch {
        this.analyst?.terminate();
        this.analyst = undefined;
        this.onAnalysisError();
      }
    }
    this.message.postMessage({ tracking });
  }
}

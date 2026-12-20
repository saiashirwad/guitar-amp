import { Bank } from "./bank.ts";
import { Notes, type PitchMode } from "./notes.ts";
import type { Pitch } from "./tracker.ts";

import { Room } from "./room.ts";
import type { Detection, Tracking } from "./listener.ts";
import TabWorker from "./transcribe-worker.ts?worker&inline";
import { standard, detectorTuning } from "./setup.ts";
import type { Transcription } from "./transcription.ts";
import { defaultGuitar, velocity, type Guitar } from "./touch.ts";
export class MidiEngine {
  guitar = defaultGuitar();
  private analyst?: Worker;
  onSetup = (_guitar: Guitar) => {};
  onTab = (_tab: Transcription) => {};
  onRecordedTab = (_tab: Transcription) => {};
  onAnalysisError = () => {};
  configure(guitar: Guitar) {
    const changed =
      JSON.stringify(this.guitar.setup ?? standard()) !==
      JSON.stringify(guitar.setup ?? standard());
    const newGate = this.guitar.threshold !== guitar.threshold;
    this.guitar = structuredClone(guitar);
    this.onSetup(this.guitar);
    if (changed) this.restart();
    else if (newGate)
      this.analyst?.postMessage({ threshold: guitar.threshold });
  }
  private epoch = 0;
  private last: Pitch[] = [];
  private message?: MessagePort;
  private context?: AudioContext;
  private drawn = false;
  private preview: Pitch[] = [];
  private paint(played: Pitch[]) {
    this.preview = played;
    if (this.drawn) return;
    this.drawn = true;
    requestAnimationFrame(() => {
      this.drawn = false;
      this.onNotes(this.last, this.preview);
    });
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
      .map((p) => ({
        ...p,
        velocity: velocity(p.velocity, this.guitar.sensitivity),
      }));
    this.render(this.last);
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
  get solo() {
    return this.single;
  }
  set solo(value: boolean) {
    this.single = value;
    this.onSettings();
    this.restart();
  }
  onNotes: (raw: Pitch[], played: Pitch[]) => void = () => {};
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
  private manual = new Map<number, number>();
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
    const input = [...this.manual]
      .reverse()
      .map(([midi, velocity]) => ({ midi, velocity }))
      .concat(raw);
    const played = this.notes.update(
      this.solo ? input.slice(0, 1) : input,
      this.mode,
      this.transpose,
    );
    this.bank?.update(played, this.mode === "snap");
    this.paint(played);
  }
  key(midi: number, down: boolean) {
    if (!this.enabled) return;
    if (down) this.manual.set(midi, 0.75);
    else this.manual.delete(midi);
    this.render(this.last);
  }
  enable(enabled: boolean) {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.onSettings();
    this.restart();
  }
  source(playing: boolean) {
    this.playing = playing;
    this.restart();
  }
  private restart() {
    this.manual.clear();
    this.last = [];
    this.notes.stop();
    this.bank?.stop();
    this.paint([]);
    this.analyst?.terminate();
    this.analyst = undefined;
    this.onTab({ frame: 0, notes: [] });
    const tracking: Tracking = {
      ...detectorTuning(this.guitar.setup),
      epoch: ++this.epoch,
      mode: this.enabled && this.playing ? (this.solo ? "solo" : "poly") : null,
    };
    if (!this.message || !this.context) return;
    if (tracking.mode) {
      try {
        const worker = (this.analyst = new TabWorker());
        const { port1, port2 } = new MessageChannel();
        const rate = this.context.sampleRate;
        worker.onmessage = ({ data }: { data: Transcription }) => {
          if (this.analyst !== worker || !this.context) return;
          this.onRecordedTab(data);
          if (
            !data.notes.length ||
            this.context.currentTime - data.frame / rate < 0.35
          )
            this.onTab(data);
        };
        worker.onerror = () => {
          if (this.analyst === worker) this.onAnalysisError();
          worker.terminate();
        };
        worker.postMessage(
          {
            port: port1,
            rate,
            setup: this.guitar.setup ?? standard(),
            poly: !this.single,
            threshold: this.guitar.threshold,
          },
          [port1],
        );
        this.message.postMessage({ tracking, analysis: port2 }, [port2]);
        return;
      } catch {
        this.analyst?.terminate();
        this.onAnalysisError();
      }
    }
    this.message.postMessage({ tracking });
  }
}

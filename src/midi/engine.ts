import { Bank } from "./bank.ts";
import { Notes, type PitchMode } from "./notes.ts";
import type { Pitch } from "./tracker.ts";

import { Room } from "./room.ts";
import type { Detection, Tracking } from "./listener.ts";
import { standard, detectorTuning } from "./setup.ts";
import { defaultGuitar, velocity, type Guitar } from "./touch.ts";
export class MidiEngine {
  guitar = defaultGuitar();
  configure(guitar: Guitar) {
    const changed =
      JSON.stringify(this.guitar.setup ?? standard()) !==
      JSON.stringify(guitar.setup ?? standard());
    this.guitar = structuredClone(guitar);
    if (changed) this.restart();
  }
  private epoch = 0;
  private last: Pitch[] = [];
  private message?: MessagePort;
  private context?: AudioContext;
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
        midi: p.midi,
        // Let the detector identify repicks. A velocity change during a
        // bend should only adjust dynamics in the instrument bank.
        attack: p.attack ?? false,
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
  private single = false;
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
  // Internal voices use the full floating point pitch. Keep one MIDI
  // attack in the session log over slides of up to an octave as well.
  private bendRange = 12;
  snapshot() {
    return {
      tracking: this.enabled ? (this.single ? "solo" : "poly") : null,
      instrument: this.instrument,
      mode: this.mode,
      transpose: this.transpose,
      bendRange: this.bendRange,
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
  setPort(port?: MIDIOutput, range = 2) {
    const next = port ? range : 12;
    if (this.port === port && this.bendRange === next) return;
    this.notes.stop();
    this.port = port;
    this.bendRange = next;
    this.onSettings();
    this.render(this.last);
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
    const played = this.notes.update(
      raw,
      this.mode,
      this.transpose,
      this.bendRange,
    );
    this.bank?.update(played, this.mode === "snap");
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
    this.last = [];
    this.notes.stop();
    this.bank?.stop();
    const tracking: Tracking = {
      ...detectorTuning(this.guitar.setup ?? standard()),
      epoch: ++this.epoch,
      mode: this.enabled && this.playing ? (this.solo ? "solo" : "poly") : null,
    };
    this.message?.postMessage({ tracking });
  }
}

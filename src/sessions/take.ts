import { TabLog } from "./tab.ts";
import type { Transcription } from "../midi/transcription.ts";
import type { Rig } from "../amp/audio.ts";

export type Block = { capture: number } & (
  { frame: number } | { buffer: ArrayBuffer; length: number; done: boolean }
);
export async function request(
  path: string,
  data?: unknown,
  method = data === undefined ? "GET" : "POST",
) {
  const binary = data instanceof Uint8Array;
  const result = await fetch("/api/" + path, {
    method,
    signal: AbortSignal.timeout(15000),
    headers:
      data === undefined
        ? {}
        : {
            "Content-Type": binary
              ? "application/octet-stream"
              : "application/json",
          },
    body: binary ? (data as Uint8Array<ArrayBuffer>) : JSON.stringify(data),
  });
  if (result.status === 401) throw Error("Pair this browser first.");
  if (!result.ok)
    throw Error(
      result.status === 507
        ? "Session storage full. Delete older takes."
        : "Session request failed (" + result.status + ").",
    );
  return result;
}
export function settings(rig: Rig) {
  return { ...rig.midi.snapshot(), tone: rig.tone };
}
// Each take owns its upload queue, including the final partial block after disconnect.
export class Take {
  private upload: Promise<void>;
  private id = "";
  private index = 0;
  private pending = 0;
  private failed = false;
  private start = 0;
  private positions = new TabLog();
  private events: number[][] = [];
  private changes: unknown[] = [];
  private markers: number[] = [];
  private rig: Rig;
  private error: (message: string) => void;
  constructor(rig: Rig, error: (message: string) => void) {
    this.rig = rig;
    this.error = error;
    this.start = rig.clock.currentTime;
    this.upload = request("sessions", {
      sampleRate: rig.clock.sampleRate,
      revision: import.meta.env.VITE_SOURCE_REVISION ?? "unknown",
      ...settings(rig),
    })
      .then((r) => r.json())
      .then(({ id }) => {
        this.id = id;
      })
      .catch(this.abort);
  }
  private abort = (e: Error) => {
    if (!this.failed) this.error(e.message);
    this.failed = true;
  };
  private time() {
    return Math.max(
      0,
      Math.round((this.rig.clock.currentTime - this.start) * 1000),
    );
  }
  midi(bytes: number[]) {
    this.events.push([this.time(), ...bytes]);
  }
  tab(frame: Transcription) {
    this.positions.append(frame, this.rig.clock.sampleRate, this.start);
  }
  mark() {
    this.markers.push(this.time());
  }
  change() {
    this.changes.push({
      ms: this.time(),
      ...structuredClone(settings(this.rig)),
    });
  }
  block(data: Block, complete: () => void) {
    if ("frame" in data) {
      this.start = data.frame / this.rig.clock.sampleRate;
      return;
    }
    if (++this.pending > 16)
      this.abort(Error("Upload too slow. Recording stopped."));
    this.upload = this.upload
      .then(async () => {
        if (this.failed) return;
        const path = "sessions/" + this.id;
        if (data.length)
          await request(
            path + "/chunks?index=" + this.index++,
            new Uint8Array(data.buffer, 0, data.length * 4),
          );
        if (data.done)
          await request(path + "/finish", {
            events: this.events,
            tab: this.positions.rows,
            tabTruncated: this.positions.truncated,
            changes: this.changes,
            markers: this.markers,
          });
      })
      .catch(this.abort)
      .finally(() => {
        this.pending--;
        if (data.done) complete();
      });
  }
}

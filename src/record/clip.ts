import { request } from "../sessions/take.ts";
import { defaultGuitar } from "../midi/touch.ts";

export type InputSettings = Pick<
  MediaTrackSettings,
  | "sampleRate"
  | "channelCount"
  | "autoGainControl"
  | "noiseSuppression"
  | "echoCancellation"
>;

// Keep the local WAV and the private session sample-identical, including
// samples that exceed full scale. Session chunks are headerless float32.
export function wave(samples: Blob, rate: number) {
  const bytes = new ArrayBuffer(44);
  const header = new DataView(bytes);
  const tag = (offset: number, name: string) =>
    new Uint8Array(bytes, offset, name.length).set(
      new TextEncoder().encode(name),
    );
  tag(0, "RIFF");
  header.setUint32(4, 36 + samples.size, true);
  tag(8, "WAVEfmt ");
  header.setUint32(16, 16, true);
  header.setUint16(20, 3, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, rate, true);
  header.setUint32(28, rate * 4, true);
  header.setUint16(32, 4, true);
  header.setUint16(34, 32, true);
  tag(36, "data");
  header.setUint32(40, samples.size, true);
  return new Blob([bytes, samples], { type: "audio/wav" });
}

type Saved = {
  id: string;
  chunks: number;
  bytes: number;
  finishedAt: string | null;
};
const chunkBytes = 1024 * 1024;
export class Clip {
  private id?: string;
  private device: InputSettings;
  private channel: number;
  readonly rate: number;
  readonly samples: Blob;
  readonly peak: number;
  constructor(
    parts: Float32Array<ArrayBuffer>[],
    rate: number,
    channel: number,
    settings: InputSettings,
  ) {
    this.rate = rate;
    this.channel = channel;
    this.samples = new Blob(parts);
    let peak = 0;
    for (const part of parts)
      for (let i = 0; i < part.length; i++)
        peak = Math.max(peak, Math.abs(part[i]));
    this.peak = peak;
    const {
      sampleRate,
      channelCount,
      autoGainControl,
      noiseSuppression,
      echoCancellation,
    } = settings;
    this.device = {
      sampleRate,
      channelCount,
      autoGainControl,
      noiseSuppression,
      echoCancellation,
    };
  }

  get started() {
    return !!this.id;
  }
  async save(
    name: string,
    revision: string,
    progress: (value: number) => void,
  ) {
    let index = 0;
    // A lost response needn't cost a five-minute take. Resume from the
    // server's committed boundary, including a lost finish response.
    if (this.id) {
      const existing: Saved[] = await (await request("sessions")).json();
      const session = existing.find((s) => s.id === this.id);
      if (!session) this.id = undefined;
      else {
        if (
          session.bytes !==
          Math.min(session.chunks * chunkBytes, this.samples.size)
        )
          throw Error(
            "The saved data does not match this take. Download the WAV.",
          );
        if (session.finishedAt) return;
        index = session.chunks;
      }
    }
    if (!this.id) {
      const metadata = {
        kind: "input",
        sampleRate: this.rate,
        revision,
        input: {
          channel: this.channel + 1,
          settings: this.device,
          peak: this.peak,
        },
        guitar: defaultGuitar(name.trim() || "Guitar input"),
        tracking: null,
        mode: "bend",
        transpose: 0,
        bendRange: 12,
      };
      this.id = (await (await request("sessions", metadata)).json()).id;
    }
    const path = "sessions/" + this.id;
    for (
      let start = index * chunkBytes;
      start < this.samples.size;
      start += chunkBytes
    ) {
      const bytes = await this.samples
        .slice(start, start + chunkBytes)
        .arrayBuffer();
      await request(path + "/chunks?index=" + index++, new Uint8Array(bytes));
      progress((start + bytes.byteLength) / this.samples.size);
    }
    await request(path + "/finish", { events: [], changes: [], markers: [] });
  }
}

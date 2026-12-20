import type { Transcription } from "../midi/transcription.ts";

// One row per guitar voice, before MIDI snapping or transpose. Store pitch
// motion separately from the physical anchor. Times follow the audio clock.
export type TabRow = [
  startMs: number,
  endMs: number,
  key: number,
  string: number,
  fret: number,
  flags: number,
  velocity: number,
  ...curve: number[],
];
export class TabLog {
  private active = new Map<string, TabRow>();
  private points = 0;
  readonly rows: TabRow[] = [];
  truncated = false;
  append(tab: Transcription, rate: number, origin: number) {
    const ms = (frame: number) =>
      Math.max(0, Math.round((frame / rate - origin) * 1000));
    const next = new Map<string, TabRow>();
    const now = ms(tab.frame);
    for (const n of tab.notes) {
      const id = n.id + "@" + n.start;
      let row = this.active.get(id);
      if (!row) {
        if (this.rows.length >= 16000) {
          this.truncated = true;
          continue;
        }
        row = [ms(n.start), now, n.key, 0, -1, 0, Math.round(n.velocity * 127)];
        this.rows.push(row);
      }
      row[1] = now;
      row[3] = n.position?.best.string ?? 0;
      row[4] = n.position?.best.fret ?? -1;
      row[5] = n.inferred ? 2 : n.position?.confident ? 1 : 0;
      const cents = Math.round((n.midi - n.key) * 100);
      if (
        !n.inferred &&
        (row.length === 7 ||
          (now - row[row.length - 2] >= 30 &&
            Math.abs(cents - row[row.length - 1]) >= 3))
      ) {
        if (this.points++ < 65000) row.push(now, cents);
        else this.truncated = true;
      }
      next.set(id, row);
    }
    this.active = next;
  }
}

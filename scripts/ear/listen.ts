import { Listener } from "../../src/midi/listener.ts";

export interface Tone {
  start: number;
  end: number;
  key: number;
  points: number[];
}
const hop = 256;
export const rate = 48000;
const median = (xs: number[]) =>
  [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
export function listen(audio: Float32Array, kernel?: WebAssembly.Module) {
  const detector = new Listener(rate, "solo", kernel);
  const contour: (number | undefined)[] = [];
  let peak = 0;
  for (const x of audio) peak = Math.max(peak, Math.abs(x));
  if (peak < 0.001) return [];
  for (let i = 0; i + hop <= audio.length; i += hop) {
    const p = detector.push(audio.subarray(i, i + hop), 0.65 / peak)?.[0];
    contour.push(p && p.velocity > 0.075 ? p.midi : undefined);
  }
  const result: Tone[] = [];
  let start = 0,
    center = 0,
    points: number[] = [];
  function close(end: number) {
    if (points.length >= 14) {
      const key = Math.round(median(points));
      const previous = result.at(-1);
      if (previous && previous.key === key && start - previous.end < 0.055) {
        previous.end = end;
        previous.points.push(...points);
      } else result.push({ start, end, key, points });
    }
    points = [];
  }
  for (let i = 0; i < contour.length; i++) {
    const nearby = contour
      .slice(Math.max(0, i - 4), i + 5)
      .filter((n): n is number => n !== undefined);
    const time = Math.max(0, (i * hop) / rate - 0.012);
    if (nearby.length < 4) {
      close(time);
      continue;
    }
    const pitch = median(nearby);
    if (Math.abs(pitch - center) > 0.74) close(time);
    if (!points.length) {
      start = time;
      center = pitch;
    }
    points.push(pitch);
    center = 0.95 * center + 0.05 * pitch;
  }
  close(audio.length / rate);
  return result;
}

// Use native media playback for pitch-preserving slow practice.
import { rate } from "./listen.ts";
export function wave(pcm: Float32Array) {
  const wav = new ArrayBuffer(44 + pcm.length * 2);
  const view = new DataView(wav);
  function ascii(offset: number, text: string) {
    for (let i = 0; i < text.length; i++)
      view.setUint8(offset + i, text.charCodeAt(i));
  }
  ascii(0, "RIFF");
  view.setUint32(4, wav.byteLength - 8, true);
  ascii(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++)
    view.setInt16(
      44 + 2 * i,
      Math.round(32767 * Math.max(-1, Math.min(pcm[i], 1))),
      true,
    );
  return new Blob([wav], { type: "audio/wav" });
}

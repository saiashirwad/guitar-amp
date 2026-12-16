import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { amplifier } from "../src/amp/model.ts";
import { presets } from "../src/amp/presets.ts";

const raw = execFileSync(
  "ffmpeg",
  [
    "-loglevel",
    "error",
    "-i",
    "src/guitar.mp3",
    "-ar",
    "48000",
    "-f",
    "f32le",
    "-",
  ],
  { maxBuffer: 5_000_000 },
);
const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
mkdirSync("renders", { recursive: true });
for (const tone of presets) {
  const processSample = amplifier(48000, tone);
  const output = Float32Array.from({ length: samples.length + 48000 }, (_, i) =>
    processSample((samples[i] ?? 0) * 0.35),
  );
  const rms = Math.sqrt(output.reduce((s, v) => s + v * v, 0) / output.length);
  const peak = output.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  console.log(
    tone.name,
    (20 * Math.log10(rms)).toFixed(1),
    "dBFS RMS",
    peak.toFixed(3),
    "peak",
  );
  if (!(peak < 0.91 && rms > 0.005)) throw Error("Unexpected output");
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-loglevel",
      "error",
      "-ar",
      "48000",
      "-f",
      "f32le",
      "-ac",
      "1",
      "-i",
      "-",
      "renders/" + tone.name.replaceAll(" ", "-") + ".wav",
    ],
    { input: Buffer.from(output.buffer) },
  );
}

// Cost of the audio quantum that actually runs the full polyphonic detector.
// Run on an otherwise idle machine. No samples cross a process or worker boundary.
import { execFileSync } from "node:child_process";
import { Listener } from "../../src/midi/listener.ts";
import { detectorTuning, fourths } from "../../src/midi/setup.ts";
const rate = 48000,
  quantum = 128,
  hop = 512;
const raw = execFileSync(
  "ffmpeg",
  [
    "-v",
    "error",
    "-i",
    "public/riffs/fourths-poly.mp3",
    "-ar",
    String(rate),
    "-f",
    "f32le",
    "-",
  ],
  { maxBuffer: 3 << 20 },
);
const pcm = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
const costs: number[] = [];
const listener = new Listener(
  rate,
  "poly",
  undefined,
  detectorTuning(fourths()),
);
const samples = Math.floor(pcm.length / hop) * hop;
for (let pass = 0; pass < 8; pass++) {
  for (let i = 0; i < samples; i += quantum) {
    const block = pcm.subarray(i, i + quantum);
    if (pass < 2 || (i + quantum) % hop !== 0) {
      listener.push(block, 1);
      continue;
    }
    const t = performance.now();
    listener.push(block, 1);
    costs.push(performance.now() - t);
  }
}
costs.sort((a, b) => a - b);
const q = (p: number) => Number(costs[Math.floor(costs.length * p)].toFixed(4));
const budget = (1000 * quantum) / rate;
console.log(
  JSON.stringify(
    {
      rate,
      quantum,
      hop,
      passes: 6,
      observations: costs.length,
      units: "ms",
      budget,
      p50: q(0.5),
      p95: q(0.95),
      p99: q(0.99),
      overBudget: costs.filter((v) => v > budget).length,
    },
    null,
    2,
  ),
);

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { fixtures, rate } from "./lab/fixtures.ts";
import { analyze, truth, type Report } from "./lab/analysis.ts";
import { score } from "./lab/metrics.ts";

// Use the same quantized samples in the metrics, plots and audio comparison.
const reports: Report[] = fixtures().map((f) => {
  const pcm = Int16Array.from(f.audio, (x) =>
    Math.round(Math.max(-1, Math.min(0.99996, x)) * 32768),
  );
  f.audio = Float32Array.from(pcm, (x) => x / 32768);
  const report = {
    name: f.name,
    description: f.description,
    pcm: Buffer.from(pcm.buffer).toString("base64"),
    solo: analyze(f, true),
    poly: analyze(f, false),
    truth: truth(f),
  };
  console.log("Analyzed", f.name);
  return report;
});
const metrics = reports.flatMap(({ name, truth, solo, poly }) =>
  truth
    ? [{ name, solo: score(solo, truth, rate), poly: score(poly, truth, rate) }]
    : [],
);
mkdirSync("lab", { recursive: true });
writeFileSync("lab/metrics.json", JSON.stringify(metrics, null, 2));
await build({
  configFile: false,
  root: resolve("scripts/lab"),
  publicDir: false,
  plugins: [viteSingleFile()],
  build: { outDir: resolve("lab"), emptyOutDir: false },
});
const path = "lab/index.html";
const html = readFileSync(path, "utf8");
const payload = JSON.stringify({ reports, rate }).replaceAll("<", "\\u003c");
writeFileSync(
  path,
  html.replace(
    "<!--analysis-->",
    () => '<script type="application/json" id="data">' + payload + "</script>",
  ),
);
console.log("Open", resolve(path));

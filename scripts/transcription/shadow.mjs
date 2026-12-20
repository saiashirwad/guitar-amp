// Run from a private scratch directory with verified upstream assets, see research notes.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const assets = {
  "beam_decoder.js":
    "5092a489887b79907e5cd862d185f588f321da1818724c5ef54a8a3dc1f0ca07",
  "onnx_engine.js":
    "90dfbd9ae4de225439b76b1762935311ff489d7c96e912780b04e6dad3b2016e",
  "basic_pitch.onnx":
    "2c3c1d144bfa61ad236e92e169c13535c880469a12a047d4e73451f2c059a0ec",
  "guitar_v9_int8.onnx":
    "6f3bb1bc41a6bd454aa0938335a053b96e265c7fe1a1135e4703ea28d30bc352",
};
for (const [name, hash] of Object.entries(assets)) {
  if (createHash("sha256").update(readFileSync(name)).digest("hex") !== hash)
    throw Error("Asset mismatch " + name);
}
const local = createRequire(resolve("package.json"));
const ort = local("onnxruntime-web");
const { BrowserGuitarEngine } = await import(
  pathToFileURL(resolve("onnx_engine.js")).href
);
ort.env.wasm.numThreads = 1;
const engine = new BrowserGuitarEngine("");
engine.ort = ort;
const load = (file) =>
  ort.InferenceSession.create(new Uint8Array(readFileSync(file)), {
    executionProviders: ["wasm"],
  });
engine.bpSess = await load("basic_pitch.onnx");
engine.modelSess = await load("guitar_v9_int8.onnx");
const examples = JSON.parse(readFileSync("manifest.json", "utf8"));
const buffer = new Float32Array(96000);
for (let i = 0; i < 5; ++i) await engine.inferLiveHop(buffer, 48000, null);
for (const example of examples) {
  const audio = new Float32Array(
    Uint8Array.from(readFileSync(example.path)).buffer,
  );
  for (const ms of example.checkpoints ?? [80, 240]) {
    const end = example.onset + 48 * ms;
    const snippet = audio.subarray(Math.max(0, end - buffer.length), end);
    buffer.fill(0);
    buffer.set(snippet, buffer.length - snippet.length);
    const start = performance.now();
    const result = await engine.inferLiveHop(buffer, 48000, null);
    const wall = performance.now() - start;
    console.log(
      JSON.stringify({
        ...example,
        ms,
        frets: result.frame.frets,
        raw: result.ms,
        wall,
      }),
    );
  }
}

import test from "node:test";
import assert from "node:assert/strict";
import { presets } from "../src/amp/presets.ts";

test("Dry passes untouched samples, even when switching presets, and Amp resumes", async () => {
  class Stub {
    port = {
      onmessage: ({ data }: { data: unknown }) => {
        void data;
      },
    };
    process(_inputs: Float32Array[][], _outputs: Float32Array[][]) {}
  }
  let Processor: new (options: AudioWorkletNodeOptions) => Stub = Stub;
  Object.assign(globalThis, {
    AudioWorkletProcessor: Stub,
    sampleRate: 48000,
    registerProcessor: (_name: string, ctor: typeof Processor) =>
      (Processor = ctor),
  });
  await import("../src/amp/processor.ts");
  const amp = new Processor({
    processorOptions: { tone: presets[0], dry: false },
  });
  const input = Float32Array.from(
    { length: 128 },
    (_, i) => 0.1 * Math.sin((Math.PI * i) / 64),
  );
  const output = new Float32Array(128);
  function render() {
    amp.process([[input]], [[output]]);
  }
  amp.port.onmessage({ data: { inputGain: 0.35 } });
  render();
  assert.notDeepEqual(output, input);
  amp.port.onmessage({ data: { dry: true } });
  for (let i = 0; i < 6; i++) render();
  assert.deepEqual(output, input);
  amp.port.onmessage({ data: { tone: presets[1] } });
  render();
  assert.deepEqual(output, input);
  amp.port.onmessage({ data: { dry: false } });
  for (let i = 0; i < 6; i++) render();
  assert.notDeepEqual(output, input);
  assert.ok(output.some((v) => Math.abs(v) > 0.01));
});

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

test("MIDI-only worklet never monitors the dry input and releases a disconnected string", async () => {
  const heard: number[][] = [];
  const levels: number[] = [];
  class Node {
    port = {
      onmessage: (_e: { data: unknown }) => {},
      postMessage: (msg: { pitches?: { midi: number }[]; peak?: number }) => {
        if (msg.peak !== undefined) levels.push(msg.peak);
        if (msg.pitches) heard.push(msg.pitches.map((p) => Math.round(p.midi)));
      },
    };
    process(_input: Float32Array[][], _out: Float32Array[][]) {}
  }
  let Processor: new (options: AudioWorkletNodeOptions) => Node = Node;
  Object.assign(globalThis, {
    AudioWorkletProcessor: Node,
    sampleRate: 48000,
    currentFrame: 0,
    registerProcessor: (_name: string, ctor: typeof Processor) =>
      (Processor = ctor),
  });
  const url = new URL("../src/amp/processor.ts", import.meta.url);
  url.search = "midi";
  await import(url.href);
  const tracker = new Processor({ processorOptions: { dry: false } });
  const output = new Float32Array(128);
  const render = (i: number, connected: boolean) => {
    Object.assign(globalThis, { currentFrame: i * 128 });
    const input = Float32Array.from(
      output,
      (_, n) => 0.12 * Math.sin((2 * Math.PI * 220 * (i * 128 + n)) / 48000),
    );
    output.fill(1);
    tracker.process([connected ? [input] : []], [[output]]);
    assert.ok(output.every((x) => x === 0));
  };
  render(0, true);
  tracker.port.onmessage({ data: { tracking: { mode: "solo", epoch: 1 } } });
  for (let i = 1; i <= 70; i++) render(i, true);
  assert.deepEqual(heard.at(-1), [57]);
  tracker.port.onmessage({ data: { monitor: true, calibrate: true } });
  for (let i = 71; i <= 150; i++) render(i, false);
  assert.deepEqual(levels, Array(10).fill(0));
  assert.deepEqual(heard.at(-1), []);
});

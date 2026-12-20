import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { makeServer } from "../server/index.ts";
import { Clip, wave } from "../src/record/clip.ts";
import type { Block } from "../src/sessions/take.ts";

test("the recorder preserves one channel, stays silent and stops at exactly five minutes", async () => {
  const rate = 44100;
  let frames = 0,
    done = 0,
    interrupted = 0;
  class Worklet {
    port = {
      onmessage: (_e: { data: unknown }) => {},
      postMessage(data: Block | { interrupted: true }) {
        if ("interrupted" in data) interrupted++;
        if (!("buffer" in data)) return;
        const samples = new Float32Array(data.buffer, 0, data.length);
        if (samples.length) {
          assert.equal(samples[0], 0.25);
          assert.equal(samples.at(-1), 0.25);
        }
        frames += data.length;
        if (data.done) done++;
      },
    };
    process(_input: Float32Array[][], _out: Float32Array[][]) {}
  }
  let Processor = Worklet;
  Object.assign(globalThis, {
    AudioWorkletProcessor: Worklet,
    sampleRate: rate,
    currentFrame: 0,
    registerProcessor: (_id: string, C: typeof Worklet) => {
      Processor = C;
    },
  });
  await import("../src/record/processor.ts");
  const input = [
    new Float32Array(128).fill(-0.5),
    new Float32Array(128).fill(0.25),
  ];
  const output = new Float32Array(128);
  const rec = new Processor();
  const process = () => rec.process([input], [[output]]);
  for (let n = 0; n < 512; n++) process();
  assert.equal(frames, 0);
  rec.port.onmessage({ data: { channel: 1 } });
  for (let n = 0; n < rate * 301; n += 128) process();
  assert.equal(
    output.every((v) => v === 0),
    true,
  );
  assert.equal(frames, rate * 300);
  assert.equal(done, 1);
  assert.equal(interrupted, 0);

  const other = new Processor();
  other.port.onmessage({ data: { channel: 1 } });
  other.process([input], [[output]]);
  other.process([[input[0]]], [[output]]);
  other.port.onmessage({ data: { stop: true } });
  assert.equal(interrupted, 1);
  assert.equal(frames, rate * 300 + 128);
  assert.equal(done, 2);
});

test("input take stays local until saved and resumes a lost upload response without duplicating PCM", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "input-test-"));
  const origin = "http://localhost:8765";
  const server = makeServer(
    root,
    origin,
    join(import.meta.dirname, "../record"),
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  const base = "http://127.0.0.1:" + address.port;
  const real = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = real;
    server.close();
    rmSync(root, { recursive: true, force: true });
  });
  let calls = 0,
    cookie = "",
    drop = true;
  globalThis.fetch = async (url, options) => {
    calls++;
    const r = await real(base + url, {
      ...options,
      headers: { ...options?.headers, origin, cookie },
    });
    if (drop && String(url).endsWith("chunks?index=0") && r.ok) {
      drop = false;
      await r.text();
      throw Error("Connection interrupted");
    }
    return r;
  };
  const pcm = Float32Array.from(
    { length: 300011 },
    (_, n) => 1.125 * Math.cos(n * 0.1),
  );
  const device = {
    sampleRate: 48000,
    channelCount: 2,
    deviceId: "private-id",
    groupId: "private-group",
  };
  const clip = new Clip(
    [pcm.subarray(0, 49152), pcm.subarray(49152)],
    48000,
    1,
    device,
  );
  const wav = wave(clip.samples, clip.rate);
  const local = new Uint8Array(await wav.arrayBuffer());
  assert.equal(clip.peak, 1.125);
  assert.deepEqual(local.subarray(44), new Uint8Array(pcm.buffer));
  assert.equal(calls, 0);
  const save = () => clip.save("Clean", "test", () => {});
  await assert.rejects(save, /Pair this browser/);
  const code = readFileSync(join(root, "pairing-code"), "utf8").trim();
  const pair = await real(base + "/api/pair", {
    method: "POST",
    headers: { origin },
    body: JSON.stringify({ code }),
  });
  cookie = pair.headers.get("set-cookie")!.split(";")[0];
  await assert.rejects(save, /interrupted/);
  await save();
  const takes = await (await fetch("/api/sessions")).json();
  assert.equal(takes.length, 1);
  const [take] = takes;
  assert.equal(take.input.channel, 2);
  assert.equal(take.kind, "input");
  assert.equal(take.tracking, null);
  assert.equal(take.chunks, 2);
  assert.ok(take.finishedAt);
  assert.ok(!JSON.stringify(take).includes("private-"));
  const audio = await fetch("/api/sessions/" + take.id + "/audio");
  assert.deepEqual(new Uint8Array(await audio.arrayBuffer()), local);
});

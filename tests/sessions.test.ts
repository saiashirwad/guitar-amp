import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  statSync,
  symlinkSync,
  mkdirSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { once } from "node:events";
import { makeServer } from "../server/index.ts";
import { sessionStore } from "../server/storage.ts";

test("private recordings require pairing and persist complete chunks across restarts", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "guitar-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dist = join(root, "dist");
  mkdirSync(dist);
  writeFileSync(join(dist, "index.html"), "amp");
  symlinkSync(join(root, "pairing-code"), join(dist, "leak"));
  const origin = "https://example.test";
  const serve = async () => {
    const server = makeServer(root, origin, dist);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address !== "string");
    return { server, url: "http://127.0.0.1:" + address.port };
  };
  let running = await serve();
  t.after(() => {
    running.server.close();
  });
  let cookie = "";
  const call = (
    path: string,
    body?: string | Buffer,
    extra: Record<string, string> = {},
    method = body ? "POST" : "GET",
  ) =>
    fetch(running.url + path, {
      headers: { origin, cookie, ...extra },
      method,
      body: typeof body === "string" ? body : body && new Uint8Array(body),
    });
  assert.equal(await (await call("/")).text(), "amp");
  assert.equal((await call("/leak")).status, 404);
  const list = "/api/sessions";
  assert.equal((await call(list)).status, 401);
  const code = readFileSync(join(root, "pairing-code"), "utf8").trim();
  assert.equal(statSync(join(root, "pairing-code")).mode & 0o077, 0);
  assert.equal((await call("/api/pair", "{}")).status, 401);
  const pair = await call("/api/pair", JSON.stringify({ code }));
  const setCookie = pair.headers.get("set-cookie");
  assert(
    setCookie &&
      setCookie.includes("Secure") &&
      setCookie.includes("HttpOnly") &&
      setCookie.includes("SameSite=Strict"),
  );
  cookie = setCookie.split(";")[0];
  assert.equal(
    (await call(list, undefined, { "sec-fetch-site": "cross-site" })).status,
    403,
  );
  const start = JSON.stringify({ sampleRate: 48000, guitar: { name: "Jazz" } });
  assert.equal(
    (await call(list, start, { origin: "https://attacker.test" })).status,
    403,
  );
  assert.equal((await call(list, "{}")).status, 400);
  assert.equal((await call(list, " ".repeat(16385))).status, 413);
  const { id } = await (await call(list, start)).json();
  const path = list + "/" + id;
  const chunk = path + "/chunks?index=";
  const data = Buffer.from(new Float32Array([0, 0.5, -0.5]).buffer);
  assert.equal((await call(chunk + 1, data)).status, 409);
  assert.equal((await call(chunk + 0, Buffer.alloc(3))).status, 400);
  assert.equal((await call(chunk + 0, data)).status, 200);
  running.server.close();
  running = await serve();
  const [session] = await (await call(list)).json();
  assert.equal(session.guitar.name, "Jazz");
  assert.equal(session.bytes, 12);
  assert.equal(session.finishedAt, null);
  assert.equal((await call(chunk + 0, data)).status, 409);
  assert.equal((await call(chunk + 1, data)).status, 200);
  assert.equal((await call(path + "/finish", '{"notes":[55]}')).status, 200);
  assert.equal((await call(chunk + 2, data)).status, 409);
  const audio = path + "/audio";
  assert.equal((await call(audio, undefined, { cookie: "" })).status, 401);
  const wav = Buffer.from(await (await call(audio)).arrayBuffer());
  assert.equal(wav.readUInt32LE(24), 48000);
  assert.equal(wav.readUInt32LE(40), 24);
  assert.deepEqual(wav.subarray(44), Buffer.concat([data, data]));
  const range = await call(audio, undefined, { range: "bytes=40-55" });
  assert.equal(range.status, 206);
  assert.deepEqual(
    Buffer.from(await range.arrayBuffer()),
    wav.subarray(40, 56),
  );
  assert.equal((await call(path, undefined, {}, "DELETE")).status, 200);
  assert.deepEqual(await (await call(list)).json(), []);
  assert.equal((await call(audio)).status, 404);
});
test("quota checks include finish metadata and release space on deletion", (t) => {
  const root = mkdtempSync(join(tmpdir(), "guitar-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const store = sessionStore(root, 6);
  const { id } = store.create({ sampleRate: 44100 });
  store.append(id, "0", Buffer.alloc(4));
  assert.throws(() => store.finish(id, { too: "big" }), /storage full/);
  store.finish(id, {});
  assert.throws(() => store.create({ sampleRate: 44100 }), /storage full/);
  store.remove(id);
  assert(store.create({ sampleRate: 44100 }).id);
});

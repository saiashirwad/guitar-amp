import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import {
  createReadStream,
  mkdirSync,
  readFileSync,
  writeFileSync,
  statSync,
  realpathSync,
} from "node:fs";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { homedir } from "node:os";
import { join, extname, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import { HttpError, sessionStore } from "./storage.ts";

const directory = resolve(
  process.env.SESSION_DIR || join(homedir(), ".local/share/guitar-amp"),
);
const dist = resolve(import.meta.dirname, "../dist");
function pairingCode(root: string) {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const file = join(root, "pairing-code");
  try {
    writeFileSync(file, randomBytes(18).toString("base64url") + "\n", {
      flag: "wx",
      mode: 0o600,
    });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
  }
  const code = readFileSync(file, "utf8").trim();
  if (code.length < 24) throw new Error("Invalid pairing code file");
  return code;
}

async function body(req: IncomingMessage, max: number) {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const data of req.iterator({ destroyOnReturn: false })) {
    size += data.length;
    if (size > max) {
      req.resume();
      throw new HttpError(413, "Request too large");
    }
    parts.push(data);
  }
  return Buffer.concat(parts);
}

async function json(req: IncomingMessage, max: number) {
  const raw = await body(req, max);
  try {
    const data = JSON.parse(raw.toString());
    if (data && typeof data === "object" && !Array.isArray(data))
      return data as Record<string, unknown>;
  } catch {}
  throw new HttpError(400, "Expected a JSON object");
}

function equal(a: string, b: string) {
  const left = Buffer.from(a),
    right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

async function wave(
  req: IncomingMessage,
  res: ServerResponse,
  audio: ReturnType<ReturnType<typeof sessionStore>["audio"]>,
) {
  const { header, bytes, file } = audio;
  const size = header.length + bytes;
  let start = 0,
    end = size - 1;
  res.setHeader("Accept-Ranges", "bytes");
  if (req.headers.range) {
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (range) {
      start = range[1]
        ? Number(range[1])
        : Math.max(0, size - Number(range[2]));
      if (range[1] && range[2]) end = Math.min(end, Number(range[2]));
    }
    if (!range || start > end) {
      res.setHeader("Content-Range", "bytes */" + size);
      throw new HttpError(416, "Invalid range");
    }
    res.statusCode = 206;
    res.setHeader("Content-Range", "bytes " + start + "-" + end + "/" + size);
  }
  res.setHeader("Content-Type", "audio/wav");
  res.setHeader("Content-Length", end - start + 1);
  if (req.method === "HEAD") return res.end();
  if (start < header.length) res.write(header.subarray(start, end + 1));
  if (end < header.length) return res.end();
  await pipeline(
    createReadStream(file, {
      start: Math.max(0, start - header.length),
      end: end - header.length,
    }),
    res,
  );
}

const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".txt": "text/plain",
  ".mp3": "audio/mpeg",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};
async function asset(
  req: IncomingMessage,
  res: ServerResponse,
  path: string,
  publicDir: string,
) {
  if (!["HEAD", "GET"].includes(req.method || ""))
    throw new HttpError(405, "Method not allowed");
  const name = path.endsWith("/") ? path + "index.html" : path;
  const file = realpathSync(join(publicDir, name));
  if (!file.startsWith(publicDir + sep)) throw new HttpError(404, "Not found");
  const info = statSync(file);
  if (info.isDirectory()) {
    res.writeHead(301, { Location: path + "/" });
    return res.end();
  }
  if (!info.isFile()) throw new HttpError(404, "Not found");
  res.writeHead(200, {
    "Content-Type": types[extname(file)] || "application/octet-stream",
    "Content-Length": info.size,
    "Cache-Control": "no-cache",
  });
  if (req.method === "HEAD") return res.end();
  await pipeline(createReadStream(file), res);
}

export function makeServer(root: string, origin: string, publicDir = dist) {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  publicDir = realpathSync(publicDir);
  root = realpathSync(root);
  if (root === publicDir || root.startsWith(publicDir + sep))
    throw new Error("SESSION_DIR must be outside the public directory");
  const secure = new URL(origin).protocol === "https:";
  const key = secure ? "__Host-guitar" : "guitar";
  const code = pairingCode(root);
  const token = createHash("sha256")
    .update("guitar-session:" + code)
    .digest("hex");
  const storage = sessionStore(root);
  return createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
    res.setHeader("Cache-Control", "private, no-store");
    const send = (data: unknown, status = 200) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    };
    try {
      const url = new URL(req.url || "/", origin);
      if (url.origin !== origin || url.pathname.startsWith("//"))
        throw new HttpError(400, "Invalid path");
      const path = url.pathname;
      const method = req.method;
      if (!path.startsWith("/api/"))
        return await asset(req, res, path, publicDir);
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      const read = method === "GET" || method === "HEAD";
      if (
        ((!read || req.headers.origin) && req.headers.origin !== origin) ||
        (req.headers["sec-fetch-site"] &&
          req.headers["sec-fetch-site"] !== "same-origin")
      )
        throw new HttpError(403, "Same-origin requests only");
      if (method === "POST" && path === "/api/pair") {
        const data = await json(req, 1024);
        if (typeof data.code !== "string" || !equal(data.code.trim(), code))
          throw new HttpError(401, "Invalid pairing code");
        res.setHeader(
          "Set-Cookie",
          key +
            "=" +
            token +
            "; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000" +
            (secure ? "; Secure" : ""),
        );
        return send({ ok: true });
      }
      if (
        !req.headers.cookie
          ?.split(/; */)
          .some((c) => equal(c, key + "=" + token))
      )
        throw new HttpError(401, "Pair this browser first");
      if (path === "/api/sessions") {
        if (method === "GET") return send(storage.list());
        if (method === "POST")
          return send(storage.create(await json(req, 16 * 1024)), 201);
      }
      const route =
        /^\/api\/sessions\/([a-f0-9-]{36})(?:\/(chunks|finish|audio))?$/.exec(
          path,
        );
      if (!route) throw new HttpError(404, "Not found");
      const [, id, action] = route;
      if (read && action === "audio")
        return await wave(req, res, storage.audio(id));
      if (method === "DELETE" && !action) storage.remove(id);
      else if (method === "POST" && action === "chunks")
        storage.append(
          id,
          url.searchParams.get("index"),
          await body(req, 4 * 1024 ** 2),
        );
      else if (method === "POST" && action === "finish")
        storage.finish(id, await json(req, 8 * 1024 ** 2));
      else throw new HttpError(405, "Method not allowed");
      send({ ok: true });
    } catch (error) {
      if (res.headersSent) return res.destroy();
      if (error instanceof HttpError)
        return send({ error: error.message }, error.status);
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT" || code === "ENOTDIR")
        return send({ error: "Not found" }, 404);
      if (code === "ENOSPC") return send({ error: "Disk full" }, 507);
      send({ error: "Server error" }, 500);
    }
  });
}
if (import.meta.main) {
  if (process.argv[2] === "pair") console.log(pairingCode(directory));
  else
    makeServer(
      directory,
      process.env.SITE_ORIGIN || "https://sustain-texoport.zocomputer.io",
    ).listen(Number(process.env.PORT || 8765), "127.0.0.1");
}

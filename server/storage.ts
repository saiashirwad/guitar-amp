import {
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
  openSync,
  closeSync,
  writeSync,
  existsSync,
} from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface Summary {
  id: string;
  createdAt: string;
  sampleRate: number;
  bytes: number;
  chunks: number;
  finishedAt: string | null;
  finishBytes: number;
}

function replace(path: string, text: string) {
  writeFileSync(path + ".tmp", text, { mode: 0o600 });
  renameSync(path + ".tmp", path);
}

export function sessionStore(directory: string, capacity = 10 * 1024 ** 3) {
  const root = join(directory, "sessions");
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const sessions = new Map<string, Summary>();
  let used = 0;
  for (const id of readdirSync(root)) {
    const file = join(root, id, "meta.json");
    if (!existsSync(file)) continue;
    const summary: Summary = JSON.parse(readFileSync(file, "utf8"));
    sessions.set(id, summary);
    used += summary.bytes + summary.finishBytes;
  }

  function find(id: string) {
    const session = sessions.get(id);
    if (!session) throw new HttpError(404, "Session not found");
    return session;
  }

  function save(session: Summary) {
    replace(join(root, session.id, "meta.json"), JSON.stringify(session));
    sessions.set(session.id, session);
  }

  function check(session: Summary, size: number) {
    if (session.finishedAt)
      throw new HttpError(409, "Session already finished");
    if (used + size > capacity)
      throw new HttpError(507, "Session storage full");
  }

  // All mutations are synchronous after reading the request, so overlapping
  // requests cannot both commit the same index in this single server process.
  return {
    list: () =>
      Array.from(sessions.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
    create(metadata: Record<string, unknown>) {
      const sampleRate = Number(metadata.sampleRate);
      if (
        !Number.isInteger(sampleRate) ||
        sampleRate < 8000 ||
        sampleRate > 384000
      )
        throw new HttpError(400, "Invalid sample rate");
      if (sessions.size >= 1000 || used >= capacity)
        throw new HttpError(507, "Session storage full");
      const id = randomUUID();
      mkdirSync(join(root, id), { mode: 0o700 });
      writeFileSync(join(root, id, "input.f32"), "", { mode: 0o600 });
      save({
        ...metadata,
        sampleRate,
        id,
        createdAt: new Date().toISOString(),
        bytes: 0,
        chunks: 0,
        finishedAt: null,
        finishBytes: 0,
      });
      return { id };
    },
    append(id: string, index: string | null, data: Buffer) {
      const session = find(id);
      check(session, data.length);
      if (index !== String(session.chunks))
        throw new HttpError(409, "Unexpected chunk index");
      if (!data.length || data.length % 4)
        throw new HttpError(400, "Expected mono float32 samples");
      const bytes = session.bytes + data.length;
      if (bytes > 2 ** 30) throw new HttpError(413, "Recording reached 1 GiB");
      // Write at the committed offset. A crash before the metadata rename
      // leaves only an uncommitted tail, never a duplicate in playback.
      const fd = openSync(join(root, id, "input.f32"), "r+");
      try {
        let offset = 0;
        while (offset < data.length) {
          const written = writeSync(
            fd,
            data,
            offset,
            data.length - offset,
            session.bytes + offset,
          );
          if (!written) throw new Error("Short write");
          offset += written;
        }
      } finally {
        closeSync(fd);
      }
      save({ ...session, bytes, chunks: session.chunks + 1 });
      used += data.length;
    },
    finish(id: string, metadata: Record<string, unknown>) {
      const session = find(id);
      const text = JSON.stringify(metadata);
      const finishBytes = Buffer.byteLength(text);
      check(session, finishBytes);
      replace(join(root, id, "finish.json"), text);
      save({ ...session, finishBytes, finishedAt: new Date().toISOString() });
      used += finishBytes;
    },
    remove(id: string) {
      const session = find(id);
      rmSync(join(root, id), { recursive: true });
      sessions.delete(id);
      used -= session.bytes + session.finishBytes;
    },
    audio(id: string) {
      const { sampleRate, bytes } = find(id);
      const header = Buffer.alloc(44);
      header.write("RIFF");
      header.writeUInt32LE(36 + bytes, 4);
      header.write("WAVEfmt ", 8);
      header.writeUInt32LE(16, 16);
      header.writeUInt16LE(3, 20); // IEEE float
      header.writeUInt16LE(1, 22);
      header.writeUInt32LE(sampleRate, 24);
      header.writeUInt32LE(sampleRate * 4, 28);
      header.writeUInt16LE(4, 32);
      header.writeUInt16LE(32, 34);
      header.write("data", 36);
      header.writeUInt32LE(bytes, 40);
      return { header, bytes, file: join(root, id, "input.f32") };
    },
  };
}

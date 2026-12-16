// Rebuild committed sources in isolation, leaving the active Zo site untouched.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const revision = process.argv[2] ?? "HEAD";
const git = (...args: string[]) =>
  execFileSync("git", args, { encoding: "utf8" }).trim();
const sha = git(
  "rev-parse",
  "--verify",
  "--end-of-options",
  revision + "^{commit}",
);
const cwd = mkdtempSync(join(tmpdir(), "guitar-check-"));
try {
  const source = execFileSync("git", ["archive", sha], {
    maxBuffer: 128 * 1024 * 1024,
  });
  execFileSync("tar", ["-xf", "-"], { input: source, cwd });
  const run = (command: string, ...args: string[]) => {
    console.error(sha.slice(0, 7), command, ...args);
    return execFileSync(command, args, {
      cwd,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
      env: { ...process.env, NO_COLOR: "1", GUITAR_ARCHIVE_SHA: sha },
    }).trim();
  };
  const ffmpeg = run("ffmpeg", "-version").split("\n")[0];
  const lockHash = createHash("sha256")
    .update(readFileSync(join(cwd, "package-lock.json")))
    .digest("hex");
  run("npm", "ci", "--prefer-offline", "--no-audit", "--no-fund");
  run("npm", "run", "build");
  const tests = run(
    "node",
    "--test",
    "--test-reporter=tap",
    ...git("ls-tree", "-r", "--name-only", sha, "tests/")
      .split("\n")
      .filter((f) => f.endsWith(".test.ts")),
  );
  const counts: Record<string, number> = {};
  for (const [, name, value] of tests.matchAll(
    /^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$/gm,
  ))
    counts[name] = +value;
  if (!counts.tests || counts.tests !== counts.pass)
    throw Error("Incomplete test run");
  run("npm", "run", "lab");
  const tracking = JSON.parse(
    readFileSync(join(cwd, "lab/metrics.json"), "utf8"),
  );
  const amp = run("node", "scripts/render.ts").split("\n");
  const record = {
    sha,
    tree: git("rev-parse", sha + "^{tree}"),
    measuredAt: new Date().toISOString(),
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    ffmpeg,
    lockHash,
    tests: counts,
    tracking,
    amp,
  };
  const file =
    "docs/measurements/" + sha.slice(0, 12) + "-" + Date.now() + ".json";
  writeFileSync(file, JSON.stringify(record, null, 2) + "\n", { flag: "wx" });
  console.log(file);
} finally {
  rmSync(cwd, { recursive: true, force: true });
}

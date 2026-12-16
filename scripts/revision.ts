import { execFileSync } from "node:child_process";

// Embedded in benchmark exports and private take metadata. Never label local
// changes as a reproducible release.
export function revision(): string {
  const archived = process.env.GUITAR_ARCHIVE_SHA;
  if (archived && /^[a-f0-9]{40}$/.test(archived)) return archived;
  const git = (...args: string[]) =>
    execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  try {
    const sha = git("rev-parse", "HEAD");
    return sha + (git("status", "--porcelain") ? "-dirty" : "");
  } catch {
    return "unknown";
  }
}

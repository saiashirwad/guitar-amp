// Research ablation only. Redirect four constants inside this Node process.
// Use --import ./scripts/transcription/lower.mjs before the probe file.
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
const floor = Number(process.env.MIN_HZ ?? 53);
if (![59, 53].includes(floor)) throw Error("Choose MIN_HZ=59 or MIN_HZ=53");
registerHooks({
  load(url, context, nextLoad) {
    if (!url.match(/\/src\/midi\/(solo|tracker)\.ts$/))
      return nextLoad(url, context);
    const original = readFileSync(new URL(url), "utf-8");
    const replacements = url.endsWith("/solo.ts")
      ? [["this.rate / 62", "this.rate / " + floor]]
      : [
          [
            "Math.floor(60 / this.binHz)",
            "Math.floor(" + floor + " / this.binHz)",
          ],
          ["hz >= 60", "hz >= " + floor],
          ["hz >= 61", "hz >= " + floor],
        ];
    let source = original;
    for (const [pattern, replacement] of replacements) {
      if (source.split(pattern).length !== 2)
        throw Error("Detector changed, check " + pattern + " in " + url);
      source = source.replace(pattern, replacement);
    }
    return { shortCircuit: true, source, format: "module-typescript" };
  },
});

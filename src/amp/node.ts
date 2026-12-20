import processor from "./processor.ts?worker&url";
import { compileCorrelator } from "../midi/correlator.ts";
import type { Tone } from "./presets.ts";

export async function createAmpNode(
  ctx: AudioContext,
  tone?: Tone,
  dry = false,
) {
  const [kernel] = await Promise.all([
    compileCorrelator(),
    ctx.audioWorklet.addModule(processor),
  ]);
  const build = (kernel?: WebAssembly.Module) =>
    new AudioWorkletNode(ctx, "sustain", {
      processorOptions: { tone, dry, kernel },
      outputChannelCount: [1],
    });
  try {
    return build(kernel);
  } catch (e) {
    // Browsers that can't clone a module into the audio thread use JS.
    if (kernel && e instanceof DOMException && e.name === "DataCloneError")
      return build();
    throw e;
  }
}

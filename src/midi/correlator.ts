import { encodedKernel } from "./correlator-bytes.ts";

interface CorrelatorExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  wave(): number;
  score(): number;
  evaluate(first: number, last: number, overlap: number): void;
}

/** Call on the main thread, before posting the compiled module to the worklet. */
export async function compileCorrelator(): Promise<
  WebAssembly.Module | undefined
> {
  try {
    const bytes = Uint8Array.from(atob(encodedKernel), (c) => c.charCodeAt(0));
    return await WebAssembly.compile(bytes);
  } catch {
    // SIMD, WebAssembly or compilation may be disabled by the host.
    return undefined;
  }
}

/** Each tracker owns its memory, even when they share a compiled module. */
export function createCorrelator(module?: WebAssembly.Module) {
  if (module) {
    try {
      const api = new WebAssembly.Instance(module).exports as CorrelatorExports;
      return {
        wave: new Float64Array(api.memory.buffer, api.wave(), 2048),
        score: new Float64Array(api.memory.buffer, api.score(), 1024),
        evaluate: api.evaluate,
      };
    } catch {
      // Some worklet hosts restrict WebAssembly separately from the page.
    }
  }
  const wave = new Float64Array(2048);
  const score = new Float64Array(1024);
  function evaluate(first: number, last: number, overlap: number) {
    for (let lag = first; lag <= last; lag++) {
      const n = Math.max(overlap, lag);
      let product = 0,
        energy = 0;
      for (let i = 0; i < n; i++) {
        const x = wave[i],
          y = wave[i + lag];
        product += x * y;
        energy += x * x + y * y;
      }
      score[lag] = (2 * product) / (energy + 1e-12);
    }
  }
  return { wave, score, evaluate };
}

type Kernel = (input: Float32Array) => Float32Array;

interface Correlator extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  input(): number;
  output(): number;
  evaluate(): void;
}

async function read(url: URL) {
  const response = await fetch(url);
  if (!response.ok)
    throw new Error(`Loading ${url.pathname} failed (${response.status})`);
  return response.arrayBuffer();
}

async function load(bytes: ArrayBuffer): Promise<Kernel> {
  const { instance } = await WebAssembly.instantiate(bytes);
  const api = instance.exports as Correlator;
  const source = new Float32Array(api.memory.buffer, api.input(), 2048);
  const result = new Float32Array(api.memory.buffer, api.output(), 571);
  return (input) => {
    if (input.length !== 2048)
      throw new RangeError("Expected 2048 mono samples");
    source.set(input);
    api.evaluate();
    return result;
  };
}

/**
 * One reusable result view per kernel, in lag order from 30 through 600.
 * Copy it only when retaining results across calls. The timed call includes
 * one input copy and one JS-to-WASM transition, with no output allocation.
 */
export async function wasmKernels(): Promise<Record<string, Kernel>> {
  const [scalar, simd] = await Promise.all([
    read(new URL("./wasm-scalar.wasm", import.meta.url)),
    read(new URL("./wasm-simd.wasm", import.meta.url)),
  ]);
  const kernels: Record<string, Kernel> = { "WASM scalar": await load(scalar) };
  if (WebAssembly.validate(simd)) kernels["WASM SIMD128"] = await load(simd);
  return kernels;
}

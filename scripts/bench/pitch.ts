import { wasmKernels } from "./wasm.ts";
import { gpuPitch } from "./gpu.ts";
import { batchKernel, jsKernel } from "./cpu.ts";

export type Row = {
  task: string;
  method: string;
  median: number;
  p95: number;
  error: number;
};
export function stats(times: number[]) {
  const ordered = times.sort((a, b) => a - b);
  return {
    median: ordered[Math.floor(times.length / 2)],
    p95: ordered[Math.ceil(times.length * 0.95) - 1],
  };
}
export async function pitch(
  device: GPUDevice | null,
  report: (r: Row) => void,
  fail: (s: string) => void,
) {
  const kernels: Record<string, ReturnType<typeof jsKernel>> = {
    JavaScript: jsKernel(),
  };
  try {
    Object.assign(kernels, await wasmKernels());
  } catch (e) {
    fail(String(e));
  }
  for (const n of [1, 32]) {
    const task = n === 1 ? "Pitch · single" : "Pitch · batch of 32";
    const input = Float32Array.from(
      { length: 2048 * n },
      (_, i) =>
        Math.sin(0.021 * i) +
        0.33 * Math.sin(i * 0.046) +
        0.14 * Math.sin(0.125 * i),
    );
    const expected = batchKernel(jsKernel(), n)(input);
    async function measure(
      method: string,
      compute: () => Float32Array | Promise<Float32Array>,
      repeat = 1,
    ) {
      // Group small synchronous calls to exceed timer precision.
      const times = [];
      let result: Float32Array = expected;
      for (let i = -5; i < (n === 1 ? 45 : 21); i++) {
        const start = performance.now();
        for (let j = 0; j < repeat; j++) {
          const value = compute();
          result = value instanceof Float32Array ? value : await value;
        }
        if (i >= 0) times.push((performance.now() - start) / repeat);
        if (i % 10 === 0) await new Promise((r) => setTimeout(r, 0));
      }
      let error = 0;
      for (let j = 0; j < expected.length; j++)
        error = Math.max(error, Math.abs(expected[j] - result[j]));
      if (!Number.isFinite(error) || error > 1e-4)
        throw Error(method + " failed accuracy check, error " + error);
      report({ task, method, ...stats(times), error });
    }
    for (const [name, kernel] of Object.entries(kernels)) {
      const cpu = batchKernel(kernel, n);
      await measure(name, () => cpu(input), n === 1 ? 24 : 1);
    }
    const worker = new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
    });
    try {
      await measure(
        "JS worker",
        () =>
          new Promise<Float32Array>((resolve, reject) => {
            worker.onmessage = (e) => resolve(e.data);
            worker.onerror = (e) => reject(Error(e.message));
            worker.postMessage(input);
          }),
      );
    } catch (e) {
      fail(String(e));
    } finally {
      worker.terminate();
    }
    if (!device) continue;
    for (const reduce of [false, true]) {
      try {
        const gpu = await gpuPitch(device, n, reduce);
        try {
          await measure(reduce ? "WebGPU reduction" : "WebGPU per lag", () =>
            gpu.run(input),
          );
        } finally {
          gpu.close();
        }
      } catch (e) {
        fail(String(e));
      }
    }
  }
}

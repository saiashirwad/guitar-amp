import { v30 } from "../../src/amp/v30.ts";


// Recover the exact resampled 48 kHz impulse from the production cabinet.
const taps = 384;
const history = taps - 1;
const group = 64;
const shader = `
@group(0) @binding(0) var<storage, read> signal: array<f32>;
@group(0) @binding(1) var<storage, read> coefficients: array<f32>;
@group(0) @binding(2) var<storage, read_write> result: array<f32>;

@compute @workgroup_size(${group})
fn convolve(@builtin(global_invocation_id) id: vec3u) {
  let newest = id.x + ${history}u;
  var sum = 0.0;
  for (var k = 0u; k < ${taps}u; k++) {
    sum += coefficients[k] * signal[newest - k];
  }
  result[id.x] = sum;
}`;

interface Result {
  task: string;
  method: string;
  median: number;
  p95: number;
  error: number;
}

function summarize(
  method: string,
  times: number[],
  actual: Float32Array,
  reference: Float32Array,
): Result {
  let error = 0;
  for (let i = 0; i < actual.length; i++) {
    error = Math.max(error, Math.abs(reference[i] - actual[i]));
  }
  if (!(error <= 1e-5)) throw Error(`${method} V30 FIR error: ${error}`);
  times.sort((a, b) => a - b);
  return {
    task: `Cab · ${actual.length} samples`,
    method,
    median: times[Math.floor(times.length / 2)],
    p95: times[Math.ceil(times.length * 0.95) - 1],
    error,
  };
}

export async function fir(device: GPUDevice | null): Promise<Result[]> {
  const rows: Result[] = [];
  const cabinet = v30(48000);
  const impulse = Float32Array.from({ length: taps }, (_, i) =>
    cabinet(i === 0 ? 1 : 0),
  );
  const pipeline = device
    ? await device.createComputePipelineAsync({
        layout: "auto",
        compute: {
          module: device.createShaderModule({ code: shader }),
          entryPoint: "convolve",
        },
      })
    : null;

  for (const frames of [128, 16384]) {
    // Include real history instead of silently skipping leading taps on short blocks.
    const input = Float32Array.from(
      { length: frames + history },
      (_, i) =>
        0.23 * Math.sin(i * 0.036) +
        0.15 * Math.cos(i * 0.079) +
        0.08 * Math.sin(i * i * 0.031),
    );
    const streaming = v30(48000);
    const reference = input.map(streaming).subarray(history);
    const out = new Float32Array(frames);
    const direct = () => {
      for (let i = 0; i < frames; i++) {
        let sum = 0;
        for (let j = 0; j < taps; j++)
          sum += impulse[j] * input[i + history - j];
        out[i] = sum;
      }
    };
    // Batch tiny JS blocks to make the browser timer resolution insignificant.
    const batch = frames === 128 ? 24 : 1;
    for (let i = 0; i < 6; i++) direct();
    const cpuTimes = [];
    for (let i = 0; i < 21; i++) {
      const start = performance.now();
      for (let j = 0; j < batch; j++) direct();
      cpuTimes.push((performance.now() - start) / batch);
    }
    rows.push(summarize("JavaScript", cpuTimes, out, reference));

    if (!device || !pipeline) continue;
    const usage = GPUBufferUsage;
    const storage = usage.STORAGE | usage.COPY_DST;
    const source = device.createBuffer({
      size: input.byteLength,
      usage: storage,
    });
    const filter = device.createBuffer({
      size: impulse.byteLength,
      usage: storage,
    });
    const target = device.createBuffer({
      size: out.byteLength,
      usage: usage.STORAGE | usage.COPY_SRC,
    });
    const readback = device.createBuffer({
      size: out.byteLength,
      usage: usage.MAP_READ | usage.COPY_DST,
    });
    try {
      const bindings = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [source, filter, target].map((buffer, binding) => ({
          binding,
          resource: { buffer },
        })),
      });
      // Coefficients are fixed across blocks. Time the entire host round trip
      // for each new input, including upload, encoding, synchronization and copy.
      device.queue.writeBuffer(filter, 0, impulse);
      const gpuTimes = [];
      const deadline = performance.now() + 1500;
      for (let i = -3; i < 21; i++) {
        const start = performance.now();
        device.queue.writeBuffer(source, 0, input);
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, bindings);
        pass.dispatchWorkgroups(frames / group);
        pass.end();
        encoder.copyBufferToBuffer(target, 0, readback, 0, out.byteLength);
        device.queue.submit([encoder.finish()]);
        await readback.mapAsync(GPUMapMode.READ);
        out.set(new Float32Array(readback.getMappedRange()));
        readback.unmap();
        const end = performance.now();
        if (i >= 0) gpuTimes.push(end - start);
        if (i >= 4 && end > deadline) break;
      }
      rows.push(summarize("WebGPU", gpuTimes, out, reference));
    } finally {
      for (const buffer of [source, filter, target, readback]) buffer.destroy();
    }
  }
  return rows;
}

// Optional accelerator. The caller owns the device and must await each result
// before submitting another frame. Never run GPU work in the AudioWorklet.
import { d, std, tgpu } from "typegpu";
import { hz } from "./notes.ts";
import {
  harmonics,
  partialGrid,
  scoreStretch,
  stretchGrid,
  tuningGrid,
} from "./stretch.ts";

export async function gpuStretch(device: GPUDevice, bins: number) {
  const lanes = 128;
  const rowSize = partialGrid.length / stretchGrid.length;
  const columns = tuningGrid.length;
  if (columns > lanes) throw Error("Stretch grid exceeds workgroup size");
  const root = tgpu.initFromDevice({ device });
  const power = root.createReadonly(d.arrayOf(d.f32, bins));
  const offsets = root.createReadonly(d.arrayOf(d.f32, columns), tuningGrid);
  const partials = root.createReadonly(
    d.arrayOf(d.f32, partialGrid.length),
    partialGrid,
  );
  const params = root.createUniform(d.struct({ base: d.f32, count: d.u32 }));
  const shared = tgpu.workgroupVar(d.arrayOf(d.vec2f, lanes));
  const rows = d.arrayOf(d.vec2f, stretchGrid.length);
  const winners = root.createMutable(rows);
  const staging = root.createBuffer(rows).$addFlags(GPUBufferUsage.MAP_READ);

  // Each workgroup scores one candidate stiffness at every fine-tuning
  // offset. Keep idle lanes through all barriers. Compare column IDs on ties
  // to preserve the CPU loop's preference for the first maximum.
  const scoreGrid = tgpu.computeFn({
    workgroupSize: [lanes],
    in: { group: d.builtin.workgroupId, lane: d.builtin.localInvocationIndex },
  })(({ group, lane }) => {
    "use gpu";
    let sum = d.f32(-1);
    if (lane < columns) {
      sum = 0;
      const base = params.$.base * offsets.$[lane];
      for (let h = d.u32(0); h < params.$.count; h++) {
        const bin = base * partials.$[group.x * rowSize + h];
        const index = d.u32(bin);
        const a = power.$[index];
        sum += a + (bin - d.f32(index)) * (power.$[index + 1] - a);
      }
    }
    shared.$[lane] = d.vec2f(sum, d.f32(lane));
    std.workgroupBarrier();
    for (let step = d.u32(lanes / 2); step > 0; step >>>= 1) {
      if (lane < step) {
        const left = shared.$[lane];
        const right = shared.$[lane + step];
        if (right.x > left.x || (right.x === left.x && right.y < left.y)) {
          shared.$[lane] = d.vec2f(right);
        }
      }
      std.workgroupBarrier();
    }
    if (lane === 0) {
      winners.$[group.x] = d.vec2f(shared.$[0]);
    }
  });

  const close = () => {
    for (const bind of [power, offsets, partials, params, winners])
      bind.buffer.destroy();
    staging.destroy();
    root.destroy();
  };
  try {
    const pipeline = root.createComputePipeline({ compute: scoreGrid });
    await pipeline.initAsync();
    return {
      close,
      async run(spectrum: Float32Array, binHz: number, midi: number) {
        const frequency = hz(Math.round(midi));
        const count = harmonics(frequency, (bins - 1) * binHz);
        if (!count || bins !== spectrum.length || !(binHz > 0))
          throw Error("Invalid pitch or spectrum size for the TypeGPU grid");
        const base = frequency / binHz;
        params.write({ base, count });
        power.write(spectrum);
        const encoder = root.createCommandEncoder();
        pipeline.with(encoder).dispatchWorkgroups(stretchGrid.length);
        staging.copyFrom(winners.buffer, encoder);
        encoder.submit();
        const scores = await staging.read();
        let peak = -Infinity;
        for (const row of scores) peak = Math.max(peak, row.x);

        // Float32 rounding can swap adjacent cents. Recheck the winning
        // offset and its neighbors in JS on rows near the maximum. Usually
        // this is three candidates out of 9696. Preserve both scores so a
        // bad GPU result cannot be hidden by the higher-precision check.
        let best = -Infinity,
          stiffness = 0,
          cents = 0;
        for (let i = 0; i < scores.length; i++) {
          if (peak - scores[i].x > count * 1e-4) continue;
          const center = scores[i].y;
          for (
            let j = Math.max(0, center - 1);
            j <= Math.min(columns - 1, center + 1);
            j++
          ) {
            const sum = scoreStretch(
              spectrum,
              base * tuningGrid[j],
              i * rowSize,
              count,
            );
            if (sum > best) {
              best = sum;
              cents = j - 50;
              stiffness = stretchGrid[i];
            }
          }
        }
        return {
          stiffness,
          cents,
          score: best / count,
          gpuScore: peak / count,
        };
      },
    };
  } catch (error) {
    close();
    throw error;
  }
}

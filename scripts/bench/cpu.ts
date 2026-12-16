export function jsKernel() {
  const result = new Float32Array(571);
  return (input: Float32Array) => {
    for (let lag = 30; lag <= 600; lag++) {
      let dot = 0,
        energy = 0;
      for (let j = 2047, stop = 2047 - Math.max(144, lag); j > stop; j--) {
        const a = input[j],
          b = input[j - lag];
        dot += a * b;
        energy += a * a + b * b;
      }
      result[lag - 30] = (2 * dot) / (energy + 1e-12);
    }
    return result;
  };
}
export function batchKernel(
  kernel: (samples: Float32Array) => Float32Array,
  n: number,
) {
  const out = new Float32Array(571 * n);
  return (input: Float32Array) => {
    for (let i = 0; i < n; i++)
      out.set(kernel(input.subarray(2048 * i, 2048 * i + 2048)), 571 * i);
    return out;
  };
}

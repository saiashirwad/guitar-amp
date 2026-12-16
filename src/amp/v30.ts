import { v30Kernel } from "./v30-kernel.ts";

const cache = new Map<number, Float32Array>();

function sinc(x: number) {
  return x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
}

// Lanczos resampling once per hardware rate. Keep eight leading samples of
// support for the edge at time zero and preserve the impulse's integral.
function kernel(rate: number) {
  if (rate === 44100) return v30Kernel;
  const cached = cache.get(rate);
  if (cached) return cached;
  const scale = 44100 / rate;
  const bandwidth = Math.min(1, 1 / scale);
  const radius = 8 / bandwidth;
  const taps = new Float32Array(Math.ceil((v30Kernel.length + radius) / scale));
  for (let i = 0; i < taps.length; i++) {
    const t = i * scale - radius;
    let sum = 0;
    for (
      let j = Math.max(0, Math.ceil(t - radius));
      j <= Math.min(v30Kernel.length - 1, t + radius);
      j++
    ) {
      sum += v30Kernel[j] * sinc((t - j) * bandwidth) * sinc((t - j) / radius);
    }
    taps[i] = sum * scale * bandwidth;
  }
  cache.set(rate, taps);
  return taps;
}

export function v30(rate: number) {
  const taps = kernel(rate);
  const n = taps.length;
  // Mirror the circular buffer to keep the dot product contiguous.
  const line = new Float32Array(2 * n);
  let head = 0;
  return (x: number) => {
    if (--head < 0) head = n - 1;
    line[head] = line[head + n] = x;
    let y = 0;
    for (let i = 0; i < n; i++) y += taps[i] * line[head + i];
    return y;
  };
}

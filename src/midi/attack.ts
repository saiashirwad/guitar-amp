/** Index of a possible attack within recent dry audio, or -1 in silence. */
export function attackStart(
  history: Float32Array,
  first: number,
  end: number,
  rate: number,
) {
  // Estimate the background before a pick. A fixed fraction of the loudest
  // sample can mistake quiet interface hum for the start of a soft pluck.
  const pre = Math.min(end - first, Math.round(rate * 0.006));
  if (pre <= 0) return -1;
  let peak = 0;
  let sum = 0;
  for (let i = first; i < first + pre; i++) sum += history[i] ** 2;
  for (let i = first; i < end; i++) peak = Math.max(peak, Math.abs(history[i]));
  const threshold = Math.max(
    0.0005,
    peak * 0.03,
    Math.min(peak * 0.25, 4 * Math.sqrt(sum / pre)),
  );
  for (let i = first; i < end; i++)
    if (Math.abs(history[i]) > threshold) return i;
  return -1;
}

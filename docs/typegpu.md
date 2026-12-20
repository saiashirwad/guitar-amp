# MIDI string analysis on TypeGPU

20 December 2026 · [Browser benchmark](https://sustain-texoport.zocomputer.io/bench/) · [String research](transcription.md)

The benchmark uses TypeGPU 0.12.12 and `unplugin-typegpu` 0.12.9 with TypeScript 7. The [Vite transform](../scripts/build-bench.ts) is local to the benchmark build. The GPU module loads only after the browser grants a WebGPU device. Guitar monitoring, note attacks and live position analysis have no GPU dependency. The original pitch and cabinet benchmarks still use raw WebGPU.

## What gets timed

The [new benchmark](../scripts/bench/stretch.ts) runs 14 deterministic synthetic plucks at 48 kHz, including five E4 variants with different partial stretch. Each measurement uses one 1,920-sample frame. One sweep warms the pipeline and three sweeps give 42 timed jobs per row. Each job finishes before the next begins. The benchmark measures computation on available audio. It excludes the 40 ms acquisition window, device I/O, worker scheduling, network fetches and shader compilation.

- **String · grid** starts with a computed log spectrum. Both implementations search 96 stiffness values and 101 tuning offsets for up to 20 harmonics.
- **String · spectrum + grid** also times the [same CPU window, FFT and log compression](../src/midi/stretch.ts) used for live analysis. Use this row to judge practical benefit.

The [TypeGPU implementation](../src/midi/gpu-stretch.ts) runs one 128-lane workgroup per stiffness value. Every valid lane scores one tuning offset. A shared-memory reduction returns one winner per group. The timing includes the spectrum upload, dispatch, copy, 768-byte readback and final CPU selection. The same buffers are reused each frame. See TypeGPU’s [compute pipeline](https://docs.swmansion.com/TypeGPU/apis/pipelines/) and [buffer](https://docs.swmansion.com/TypeGPU/apis/buffers/) documentation.

The v3 JSON report records the adapter, code revision, fixture pitches, count and parity flag. A TypeGPU row can rank only when every sample agrees with the JavaScript reference on stiffness and cents and both raw and refined scores differ by at most 0.0001. Missing adapters, setup failures and mismatches leave the CPU rows available. These checks measure numerical agreement. Neither path receives string labels.

## Why recheck a close result

We also ran an offline numerical check with the [EGFxSet notes prepared for the transcription study](../scripts/transcription/prepare.py). For each of the 240 neck and bridge examples, take the first 1,920 samples from the aligned onset and use the labeled MIDI pitch to isolate the grid calculation. Compare `searchStretch` and `gpuStretch.run` on identical spectra.

On Zo's software GPU, the raw winner matched the CPU stiffness 240/240 times and cents 239/240 times. One near-tie moved the fine tuning by one cent. The current kernel rechecks the winning offset and both neighbors in CPU precision for each row within 0.0001 of the best mean score. Both values then agreed 240/240, with worst raw mean-score difference 0.00000321. This test does not estimate transcription accuracy on unfamiliar guitars.

## Zo browser run

Headless Chromium 156 on four virtual cores with Google SwiftShader, measured during integration on the working tree based on `f6b4d33`.

| Job | CPU median / p95 | TypeGPU median / p95 |
|---|---:|---:|
| Grid | 0.3 / 0.4 ms | 5.7 / 7.0 ms |
| Spectrum + grid | 1.2 / 1.3 ms | 6.3 / 7.3 ms |

The largest raw score difference was 0.00000124 or less. Disabling WebGPU returned both CPU rows and the expected adapter warning. The software adapter uses the CPU to emulate GPU work. These timings cannot predict performance on Apple Metal or a discrete graphics card.

Run [the benchmark](https://sustain-texoport.zocomputer.io/bench/) in the foreground and save the JSON. For local builds use `npm run bench` and serve the resulting `dist/bench/` over localhost or HTTPS. Repeat on the target machine. Only consider live offload if the validated spectrum-plus-grid result improves median and p95 including readback, and the audio graph stays on time under load.

## Release retest

On [4226ce4](benchmarks/zo-frets-typegpu.json) the validated spectrum plus grid took 1.3 ms median and 1.4 ms p95 in JavaScript, and 6.1 ms median and 6.7 ms p95 in TypeGPU on SwiftShader. All 16 synthetic attacks were pitch-confirmed for each audio buffer. [With no GPU adapter](benchmarks/zo-frets-cpu.json), CPU analysis and both audio passes completed as well.

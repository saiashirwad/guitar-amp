# Where to run guitar DSP

Keep live monitoring and pitch detection on the CPU in the AudioWorklet. Profile the polyphonic estimator first if slower devices miss deadlines. WebAssembly SIMD is the most promising next experiment there. Reserve WebGPU for optional offline batches, especially many long impulse responses applied to the same recordings.

AudioWorklet determines **when and where** the browser calls a processor. JavaScript and WebAssembly are two ways to execute CPU code inside that callback. WebGPU uses a separate asynchronous device queue. These choices affect different parts of the delay between a pick attack and hearing a note.

## The time budget

At 48 kHz a 128-sample render quantum spans **2.67 ms**. At 96 kHz it spans **1.33 ms**. The browser needs time for other nodes, scheduling and mixing within that interval. Use the actual channel array length on every call, as [MDN's process documentation](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletProcessor/process) recommends. A ring buffer can adapt incompatible block sizes, but collecting more input costs time and computing an entire analysis frame in one callback still has to fit that callback. [Chrome's AudioWorklet design notes](https://developer.chrome.com/blog/audio-worklet-design-pattern) discuss both constraints.

| Path at 48 kHz | Input history | Update interval | What the player experiences |
| --- | ---: | ---: | --- |
| Amp | State retained between samples | Every sample | No intentional input lookahead. Filters and the audio system still contribute delay. |
| Solo | Up to 2,048 samples, 42.67 ms | 256 samples, 5.33 ms | Evaluates recent waveform recurrence. A clear high note can be recognized before the history fills. |
| Polyphonic | 4,096 samples, 85.33 ms | 512 samples, 10.67 ms | A centered Hann window weights the middle of the history. Chord confirmation can take additional updates. |

The tracker periods come from [Listener](../src/midi/listener.ts), [SoloTracker](../src/midi/solo.ts), [Tracker](../src/midi/tracker.ts) and [Focus](../src/midi/focus.ts). An update period is neither the time to detect a note nor a larger allowance for audio processing. A faster FFT alone cannot remove the observation time needed to distinguish close frequencies. For scale, a low guitar E at 82.4 Hz takes 12.1 ms per cycle.

## Which kernels benefit

- **Amp and live controls.** The [amp model](../src/amp/model.ts) carries filter histories, saturation, envelope and delay state forward. A sample depends on earlier samples in the same stream. Keep that serial chain close to the input. Reuse coefficient and delay storage where possible. Profile preset crossfades at their peak cost, including construction of both signal paths.
- **Single-note tracking.** The sample-pair products and energies for each candidate period can be accumulated four floats at a time with Wasm SIMD. Leave the confidence thresholds and note transitions in the existing implementation until a trace comparison demonstrates a reason to move them.
- **Chords.** Compare scalar JavaScript with a vectorized FFT, magnitude calculation and harmonic scoring. Include buffer copies, twiddle table initialization, and the cost of crossing the JavaScript/Wasm boundary. Compile and instantiate before playing, allocate fixed workspaces, and call once per block or analysis hop. Emscripten documents [128-bit SIMD and its portability limitations](https://emscripten.org/docs/porting/simd.html) and [Wasm Audio Worklets](https://emscripten.org/docs/api_reference/wasm_audio_worklets.html). A standalone Wasm kernel can also be called directly from an existing JavaScript worklet.
- **Room and cabinet response.** Keep the dry attack on a direct path. [Room](../src/midi/room.ts) already sends a separate branch through a native convolver. For a new cabinet IR establish a CPU baseline using [OfflineAudioContext](https://developer.mozilla.org/en-US/docs/Web/API/OfflineAudioContext) and ConvolverNode. If comparing raw coefficients, set [normalize](https://developer.mozilla.org/en-US/docs/Web/API/ConvolverNode/normalize) to false *before* assigning the impulse response. Include sufficient trailing silence for the decay.

## WebGPU experiment

A 128-sample mono float block holds only 512 bytes. A GPU implementation that waits on every block would have to submit commands, run the kernel, copy results to a readable buffer and wait for [mapAsync](https://developer.mozilla.org/en-US/docs/Web/API/GPUBuffer/mapAsync). That promise cannot supply a synchronous return value to the current audio callback. An ahead-of-time queue can serve pre-recorded material. With live input, waiting for four 128-frame blocks before submitting adds at least 8 ms of collection delay to the first block at 48 kHz.

Use a [dedicated worker with WebGPU](https://developer.mozilla.org/en-US/docs/Web/API/WorkerNavigator/gpu) to prototype offline convolution. Start with a batch of clips and long IRs. Reuse the input spectrum across IRs, keep FFT partitions and intermediate results on the GPU, and read back only the final waveforms or reduced measurements. Benchmark one clip against a batch to find the crossover. Validate an impulse, a silent input, a known short filter and real guitar against linear convolution. Check length, alignment, peak, RMS error and tail. Preserve the CPU path for missing adapters, device loss, or a slower result. [Chrome's compute guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/performance/data-parallel-computation) covers the transfer tradeoff and buffer reuse. TypeGPU can help author typed shaders but the underlying [WebGPU queue and mapping semantics](https://www.w3.org/TR/webgpu/) still apply.

## What the evidence supports

[Gerard Roma's Web Audio Conference comparison](https://zenodo.org/records/6767468/files/WAC_2022_paper_46.pdf) tested oscillator and filter worklets using multiple languages and native nodes. JavaScript remained competitive in those workloads. The test predates this engine and does not measure its SIMD potential. [Skare's DAFx 2024 benchmark framework](https://www.dafx.de/paper-archive/2024/papers/DAFx24_paper_56.pdf) reports substantial differences in GPU transfer overhead across hardware and emphasizes worst-case buffer delivery. Its native Metal and CUDA measurements do not predict a browser's WebGPU timings. Neither study establishes a universal speedup for this application.

## Reproducible checks

1. Run `node scripts/lab.ts` with FFmpeg available. Open the generated `lab/index.html`. Compare matched dry and amp output, then audition the tracked and reference trajectories. The generated `lab/metrics.json` reports causal note accuracy and onset delay for synthetic signals. The real clips support listening tests and have no annotated pitch timeline.
2. Compare the existing CPU worklet and any Wasm variant with identical sample rates, analysis hops, scenes and guitar clips. Report cold start separately from warmed measurements. Log median, p95, p99, maximum block cost and missed deadlines, including busy UI and preset changes. Profile the expensive analysis blocks separately from idle blocks.
3. For GPU batches, time input preparation through CPU-readable completion and report clips per second. Include shader compilation separately. Isolated shader timings omit submission, transfers and scheduling.
4. Confirm hardware latency by recording the same attack on an independent reference channel and the monitored output. Compare transients for both the dry path and synthesized response. [baseLatency](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/baseLatency) and [outputLatency](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/outputLatency) describe output-side timing. Neither captures the entire input, analysis, event delivery, voice attack and speaker path.

## Measurements on Zo

[Run the same browser test](https://sustain-texoport.zocomputer.io/bench/) or use `npm run build` and serve the built directory at localhost. The page needs a click and stays silent. There is no result collector. Copy the JSON to record it. The browser may withhold GPU access. This is a valid CPU run and should be labeled accordingly.

The [Zo run](benchmarks/zo-swiftshader.json) used headless Chromium 146, four reported logical CPUs, and Google's **SwiftShader software adapter**. Chromium returned no adapter with its default flags on this host. This run used `--enable-unsafe-webgpu --use-angle=swiftshader --use-vulkan=swiftshader --enable-features=Vulkan` in an isolated test browser. Hardware GPU performance remains unmeasured. The results below are milliseconds per completed job.

| Workload | JS | JS worker | Wasm scalar | Wasm SIMD128 | WebGPU per output | WebGPU reduction |
|---|---:|---:|---:|---:|---:|---:|
| Pitch, one frame | 0.179 | 0.300 | 0.154 | 0.038 | 2.600 | 11.200 |
| Pitch, 32 frames | 5.700 | 6.600 | 4.900 | 1.300 | 17.700 | 263.900 |
| Cabinet, 128 samples | 0.054 | | | | 2.500 | |
| Cabinet, 16,384 samples | 7.100 | | | | 15.200 | |

The pitch microbenchmark evaluates 571 normalized correlation coefficients, lags 30–600, from 2,048 samples. Each lag compares max(144, lag) pairs. This intentionally uses more work than the live detector's decimated, variable-rate search. The CPU implementations use reusable output buffers. The worker includes structured cloning, messaging and scheduling. The two compute shaders use one invocation per lag or a 64-lane workgroup to split the sum, respectively. Each GPU measurement includes upload, dispatch, copy, asynchronous mapping and readback. Setup and pipeline compilation are excluded. The pitch benchmark checks maximum absolute deviation from JS below 0.0001. Medians and p95 for very fast CPU methods use groups of 24 calls to reduce clock quantization. This smooths out scheduler spikes, so these measurements cannot establish audio callback deadline safety.

The cabinet test uses 384 taps from the app's V30 kernel and validates its outputs against streaming convolution. Even though GPU median for a short block fell slightly below the 2.67 ms audio quantum, its p95 exceeded that budget on this adapter. The app keeps convolution synchronous. For a future hardware run, check the tail alongside the median and report adapter identity. Avoid extrapolating this software result to GPUs with dedicated compute units.

The graph probe plays a synthetic phrase at 48 kHz through the real worklet and Electric Piano with ambience off, recording threshold crossings at the graph input and instrument output. The output is muted. The Zo run found 16/16 onsets, median 17.7 ms. This measures processing and scheduling inside the graph. Interface capture, converter delay, speaker buffers, and physical round trip remain unmeasured. See [the probe](../scripts/bench/audio.ts) for the timing implementation.

# Guitar audio research

[Version history, evidence and recovery instructions](versions.md)

[MIDI guitar](https://sustain-texoport.zocomputer.io/) · [Listening lab](https://sustain-texoport.zocomputer.io/lab/) · [Hardware benchmark](https://sustain-texoport.zocomputer.io/bench/)

## Musical experiments

[Find a chord by ear](https://sustain-texoport.zocomputer.io/harmony/) compares two guitar chords with the same top or bass note. Choose by sound and then reveal the grips. [Listening exercise and evidence](harmony.md).

[Hum to guitar](https://sustain-texoport.zocomputer.io/ear/) lets you try the same idea elsewhere on the neck or change how the last note feels. [Listening exercise, limitations and further ideas](ear.md).

## MIDI transcription

[Record a guitar input](input-recorder.md) describes the separate recorder, local WAV playback, private saving and how to compare amp settings.

[Polyphonic pitch and expression](poly-expression.md) covers the current pitch-only app, MIDI range, 216 synthetic phrases, 420 chord mixes and the tradeoff between fewer ghosts and missed attacks.

[Dense chords and disappearing markers](dense-chords.md) covers the live voice verifier, 420 chord mixes, real performances, and checks for brief MIDI and fretboard errors in the all-fourths examples.

[All fourths](fourths.md) covers the E A D G C F preset, tuner, two demos, repeatable attack and chord checks, and remaining octave errors.

[MIDI-only release](midi-live.md) covers the previous fretboard, tracking changes and annotated real performances. [Earlier fretboard study](live-frets.md) records the first calibration method and historical tab model. [Poly tracking](poly-recovery.md) explains the audible changes. The [TypeGPU comparison](typegpu.md) includes readback and a CPU baseline.

[Can MIDI guitar tell where a note was played?](transcription.md) compares a six-note calibration, the live detector and a browser tablature model. Includes [real-note and chord measurements](measurements/positions-633d4dd.json), alternate-tuning tests and [reproduction steps](../scripts/transcription/README.md).

## Latest live tracking result

The [bc32397 checkpoint](measurements/bc32397d0a70-1797757884085.json) passed 106 tests. See [measurements on recorded guitars](poly-expression.md#recorded-guitars).

The earlier [dd2f769 checkpoint](measurements/dd2f769efcbd-1797756667700.json) passed 103 tests. Read the [release comparison](dense-chords.md#whole-performances).

Earlier baseline at [97fb999](measurements/97fb999f2267-1797746174071.json) with 86 tests. See [24 GuitarSet performances](midi-live.md#complete-performances), [isolated plucks](measurements/strings-97fb999.json) and [chord checks](measurements/live-chords-97fb999.json).

## Decisions and evidence

| Question | Current choice | Evidence |
|---|---|---|
| Which audio buffer? | Request the minimum, then use the actual device rate. | [Foreground Mac](benchmarks/apple-buffers.json), [Home](benchmarks/home-buffers.json), [Zo](benchmarks/zo-buffers.json) |
| Where should pitch detection run? | AudioWorklet with Wasm SIMD for Solo, JavaScript fallback. Keep GPU dispatch off the live path. | [Browser measurements and sources](webgpu-research.md), [detector measurements](tracking.md) |
| When does WebGPU win? | On Apple Metal, batches of 32 pitch frames and 16,384 cabinet samples. Zo's adapter is software. | [Mac run with hidden-tab warning](benchmarks/apple-metal-3.json), [Zo SwiftShader run](benchmarks/zo-swiftshader.json), [foreground confirmation](benchmarks/apple-buffers.json) |
| How are tones voiced? | Oversampled nonlinear stages, dynamic sag, speaker filters or a measured V30 response, shaped echoes. | [Amp references, listening notes and limits](tones.md), [IR provenance and rebuild](../scripts/ir/README.md) |
| How can I check a suspected misfire? | Compare captured MIDI with a replay of the dry signal and inspect marked passages. | [Session review and limitations](sessions.md) |
| Which test material? | Real guitar for listening and note landmarks. Synthetic plucks for known pitches, timing and expression. | [Guitar recordings](riffs.md), [bowed samples](strings.md), [synthetic generator](../scripts/lab/fixtures.ts) |

## Browser measurements

The [Mac foreground run](benchmarks/apple-buffers.json) is the primary browser baseline. All 16 synthetic input notes were pitch-confirmed with both buffer settings. The minimum hint produced a median 15.385 ms processing delay, a 25.46 ms maximum and a separate 23 ms output estimate. This does not measure physical guitar-to-headphone latency. The player supplied this Chrome 159 run.

A later [Home run](benchmarks/home-buffers.json) on Chrome 152 confirmed all 16 pitches in both passes. The minimum hint yielded a 14.73 ms median and an 8 ms output estimate. Both runs favored CPU processing for live blocks and WebGPU for the larger batches. See the [Home comparison](webgpu-research.md#home-on-apple-metal).

## Audio baseline at ce4694d

The [tracking snapshot](measurements/tracking-ce4694d.json) uses scored synthetic phrases at 48 kHz. Matched Solo frames had median errors of 2.88 cents on the bend and 4.66 cents on vibrato. Solo recovered six of six alternating soft and hard picks. The Poly path recovered one of six repeated attacks and three of five attacks in the A-major strum. The strong-note filter prioritizes avoiding stray harmonics, at the cost of some overlapping octave notes. Poly is the most useful target for another round of work.

The [14 amp renders](measurements/amp-levels-ce4694d.txt) were measured against the same Les Paul recording with fixed input gain and one second of tail. RMS ranged from −18.6 to −18.4 dBFS. For listening, switch to Palm mutes for low-string definition and Blues lead for echo and note attack. The full lab includes the original dry input.

## Repeating a comparison

1. Run `npm ci` on Node 26 with FFmpeg available, then `npm test`, `npm run render`, and `npm run lab`. Compare `lab/metrics.json` with the saved tracking snapshot. Record whether FFmpeg-dependent tests ran.
2. Use `npm run build` for the site and benchmark. Run `npm run publish:lab` afterward to include the lab in the served directory. The offline lab also works directly from `lab/index.html`.
3. Keep the benchmark tab visible. Record the browser, power state, adapter, sample rate and selected audio hardware. Save its JSON under a new name in `docs/benchmarks/` with warnings intact. The app never uploads a report automatically.
4. Commit new measurements alongside the revision tested, relevant changes, interpretation and regressions. Keep old runs for comparison. Browser onset timings, detector-only timings and DSP kernel timings measure different things.

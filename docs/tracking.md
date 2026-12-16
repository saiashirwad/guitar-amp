# Solo tracking

Solo mode follows a single vibrating string. It uses the normalized square difference approach described by McLeod and Wyvill in [A Smarter Way to Find Pitch](https://quod.lib.umich.edu/cgi/p/pod/dod-idx/smarter-way-to-find-pitch.pdf?c=icmc%3Bidno%3Dbbp2372.2005.107%3Bformat%3Dpdf). The implementation compares a short recent waveform against progressively longer delays. Each delay gets at least one cycle of overlap, so a high note can speak before a low E would have finished its second cycle. A local parabola refines the frequency between samples. A check for spectral energy near the candidate helps with sympathetic strings and strongly overdriven harmonics.

The detector consumes 2,048 samples of rolling, unprocessed audio every 256 samples. Initialize with zeros. It returns fractional MIDI and a level derived from the most recent 384 samples. A fresh attack on an already sounding note can carry an extra `attack` flag. A pitch jump needs consecutive estimates, while small pitch changes track directly. Use polyphonic tracking when separate strings ring together.

## Measurements

The original onset sweep and SIMD speed comparison below survive as summaries only. The [version history](versions.md) links the later machine-readable runs. The historical 10.7 ms repeated-pick result used a reference grid. Use **15.17 ms** for comparisons with the [ce4694d snapshot](measurements/tracking-ce4694d.json), which measures delay from the exact synthetic onset sample. Both counted six of six Solo picks.

These are **detector-only** timings measured from the first synthetic signal sample to the first reported note. Interface buffers, browser scheduling, synthesis and playback contribute additional delay. An abrupt, nearly periodic synthetic pluck is easier to recognize than a muted or noisy attack.

| Note | 44.1 kHz mean / worst (ms) | 48 kHz mean / worst (ms) |
| --- | --- | --- |
| E2 | 26.8 / 30.5 | 26.6 / 30.0 |
| A2 | 21.0 / 24.3 | 20.7 / 23.7 |
| D3 | 16.4 / 19.6 | 16.3 / 19.3 |
| G3 | 14.9 / 18.1 | 14.7 / 17.7 |
| B3 | 13.8 / 17.1 | 13.6 / 16.3 |
| E4 | 12.9 / 16.0 | 12.6 / 15.3 |
| E5 | 11.4 / 14.1 | 11.1 / 13.7 |

The sweep used six harmonic profiles from [the test suite](../tests/solo.test.ts), 16 starting offsets spaced 16 samples apart and nine notes at each rate (1,728 onsets). No reported pitch was over a semitone away from its target during that sweep. The regression suite uses four offsets to keep routine runs shorter and checks the final pitch within five cents.

Run `node --test tests/solo.test.ts`. With FFmpeg on PATH, the tests decode five [example recordings](riffs.md) and verify pitch landmarks for the bend and release, blues, bass-string riff, driven solo and jazz phrase. These are selected checks rather than complete transcriptions. The recorded bend takes roughly 40 ms from its first pick noise to a stable pitch in this test. Real pick transients, a second ringing string and heavy distortion can cause brief dropouts or octave errors. Repeated notes without a clear energy increase can blend into one note.

## Repeated notes

A short drop in level followed by a burst of high-frequency energy can mark a softer pick on a ringing note. Solo mode uses that pattern alongside abrupt increases in level. Requiring a confident pitch match and a gap between attacks limits false triggers during vibrato.

In the lab's six-pick alternating-dynamics fixture the level-only trigger detected three attacks. Adding the damping and treble check brought that to six and reduced the median detected attack delay from 16 to 10.7 ms on the lab's 256-sample reference grid. Frame-by-frame comparison showed identical pitch tracks across all fifteen lab fixtures, including nine recordings. The three additional attack flags occurred only on the repeated-pick fixture. This compares two detector versions and does not establish how many attacks were present in the unannotated recordings.

## SIMD correlation

The page compiles the embedded WebAssembly module asynchronously. Each solo tracker instantiates it with independent memory and writes the filtered waveform directly into that memory. The Rust kernel evaluates eight lags at a time using four pairs of 64-bit lanes. Within each lag, products are added in the same order as the JavaScript path. Hosts that block compilation, lack SIMD128 or reject module instantiation use the JavaScript implementation.

Run `node scripts/correlator/benchmark.ts` with FFmpeg installed. This checks all synthetic and recorded lab frames first and then alternates five timed sweeps through the complete solo detector. On Node 26 in the development environment, the median time per 256-sample hop was 44.80 µs in JavaScript and 16.61 µs with SIMD (2.70× faster). All 17,378 hops in the 15 fixtures returned identical notes, velocities and attack flags. These measurements describe CPU work per call. The audio window, hop timing and interface latency are unchanged.

To regenerate the embedded bytes, install Rust 1.93.1 with `rustup target add wasm32-unknown-unknown`, then run `scripts/correlator/build.sh` and `node --test tests/correlator.test.ts`. Normal builds do not need Rust.

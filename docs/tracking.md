# Solo tracking

Solo mode follows a single vibrating string. It uses the normalized square difference approach described by McLeod and Wyvill in [A Smarter Way to Find Pitch](https://quod.lib.umich.edu/cgi/p/pod/dod-idx/smarter-way-to-find-pitch.pdf?c=icmc%3Bidno%3Dbbp2372.2005.107%3Bformat%3Dpdf). The implementation compares a short recent waveform against progressively longer delays. Each delay gets at least one cycle of overlap, so a high note can speak before a low E would have finished its second cycle. A local parabola refines the frequency between samples. A check for spectral energy near the candidate helps with sympathetic strings and strongly overdriven harmonics.

The detector consumes 2,048 samples of rolling, unprocessed audio every 256 samples. Initialize with zeros. It returns fractional MIDI and a level derived from the most recent 384 samples. A fresh attack on an already sounding note can carry an extra `attack` flag. A pitch jump needs consecutive estimates, while small pitch changes track directly. Use polyphonic tracking when separate strings ring together.

## Measurements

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

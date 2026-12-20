# Polyphonic pitch and expression

[Play in all fourths](https://sustain-texoport.zocomputer.io/?tuning=fourths) · [Tested code](https://github.com/saiashirwad/guitar-amp/tree/bc32397d0a700079ae026fc575a0c8e17fc08c75) · [Measurements](measurements/poly-expression-bc32397.json) · [106 checks](measurements/bc32397d0a70-1797757884085.json) · [Reproduce](../scripts/transcription/README.md#bends-vibrato-and-slides)

On 2026-12-20 we compared the previous Zo release [dd2f769](dense-chords.md) with `bc32397` on Zo. Restore the latter with the tag `research/poly-expression`. The app opens in **Poly** and **Bend**. All fourths is E2 A2 D3 G3 C4 F4. The browser instruments follow a fractional pitch per note. For long slides over external MIDI, select ±12 semitones in MIDI out and match the setting on channels 1–8 of the receiving instrument. The port starts at ±2 for compatibility.

## Live audio path

- [2d20c83](https://github.com/saiashirwad/guitar-amp/commit/2d20c83c5294132d5bfae53bd49bc1be8e46b88b) removes the neck, string lesson, fingering search, attack audio copy, placement worker and tab recording. Tuning, capo and fret count still bound the detector. Touch calibration and the setup tuner remain. Older session files still load. The historical offline probes can still compute positions independently.
- [3e5fd4a](https://github.com/saiashirwad/guitar-amp/commit/3e5fd4afb3e4b5d67318361c116391284a25bb00) keeps a moving pitch on one channel within the chosen bend range. A volume change during a bend no longer triggers another instrument attack. Repicking can still trigger one. Session logs use ±12 by default and store the actual range when a port is connected. Older logs assume ±2.
- [bc32397](https://github.com/saiashirwad/guitar-amp/commit/bc32397d0a700079ae026fc575a0c8e17fc08c75) gives ambiguous, unverified new chord pitches more time to settle. It uses changes in several harmonics over a steady bass to distinguish a newly picked upper note from an overtone. During a collision it follows the motion of the second and third harmonics together, with evidence required in the current audio. A weak fundamental with a strong second harmonic can otherwise sound twice. The extra overlap checks stop above three settled voices. The dense chord model remains active.

The extra confirmation can delay an uncertain attack. At 48 kHz one hop takes 10.67 ms. A high, unverified primary in a chord can need five observations instead of two. Unstable candidates can wait longer or be rejected. On the dense strums the median matched attack remained at 76 ms from scheduled pick and p95 at 117.3 ms. Among 668 common matches, 27 arrived later. The mean change was +0.67 ms and the largest increase was 74.7 ms. No extra input buffer was added.

## Expression trials

We used a phase-continuous synthetic guitar source to isolate pitch errors. Nine gestures include whole-step bends and releases, vibrato, slides across five semitones, an octave, a held bass, two ringing strings and a very bright second harmonic. Each suite varies six transpositions at 44.1 and 48 kHz. The harder suite changes phase and level, detunes each voice, changes pick timing, uses 6.7 Hz vibrato and slides down five semitones in 188 ms. These are development tests. We adjusted the detector after inspecting failures.

| Measure | Prior | Release |
|---|---:|---:|
| Phrases with the expected note-ons, initial suite | 38/108 | 108/108 |
| Phrases with the expected note-ons, harder suite | 41/108 | 102/108 |
| Missing moving pitch, initial suite | 946/7,992 | 0/7,992 |
| Missing moving pitch, harder suite | 1,749/7,992 | 51/7,992 |
| Extra pitch observations, initial / harder | 490 / 577 | 0 / 1 |
| Missing held pitch observations, initial / harder | 2 / 10 | 0 / 0 |

A phrase passes the note-on check if MIDI keys and counts match, ignoring order. This includes the benefit of moving from the old ±2 range to ±12. It does not measure pitch accuracy between attacks. The separate pitch test aligns the detector at the center of the FFT, matches a pitch once within 100 cents and omits the first 80 ms and the mute edge for sustain scoring. The per-phrase mean fraction within 25 cents reached 100% and 99.21% respectively, counting misses as errors. No notes were stuck. Four failures were extra attacks on fast descending slides over two held notes. Two were the same octave bend starting one semitone high at both sample rates.

The first fix passed nine original cases but only 100/108 after transposition. A later variant passed the first sweep and only 86/108 harder phrases. Applying overlap recovery across larger voicings reached 102/108 but left only 1,365 matched starts on the real accompaniment set. Limiting it to small groups kept the same synthetic result with 1,392 matches at the same wheel range.

## Recorded guitars

The all-fourths study mixes recorded clean EGFxSet plucks to simulate strumming in this tuning. Of 720 target attacks over 144 dense strums, matches rose from 669 to 675 and extras fell from 47 to 35. At 149 ms, fully correct chords rose from 79 to 85. Four-note chords scored 39/48, five-note chords 28/48 and six-note chords 18/48. In 132 controls with an upper octave omitted, the detector still invented that octave eight times, previously nine. The 144 thinner controls lost one matched start and emitted three fewer extras. Results were the same for both tested bend ranges on these mixes. Of the 35 dense extras, nine were repeated keys and 15 were 12, 19, 24, 28 or 31 semitones above a target. That interval alone cannot prove a harmonic caused an event.

We also replayed 24 real standard-tuned GuitarSet clips, including 12 accompaniment performances with 2,779 labeled starts. Each MIDI event can match only one label on the same key between 50 ms early and 120 ms late. A timing error can count as both a missed label and an unmatched start. An unmatched event is not necessarily a harmonic. The two subsets have informed development.

| Poly accompaniment | Matched starts | Unmatched starts | Attack F1, first / second group | Frame pitch F1, first / second group |
|---|---:|---:|---:|---:|
| [Prior](measurements/guitarset-development-dd2f769.json) and [second group](measurements/guitarset-check-dd2f769.json), ±2 | 1,403 | 1,050 | 52.71% / 54.62% | 79.40% / 80.48% |
| Release, ±2 | 1,392 | 996 | 52.96% / 54.88% | 79.78% / 81.00% |
| Release, ±12 | 1,390 | 970 | 52.95% / 55.35% | 79.78% / 81.00% |

With the new default for internal session MIDI, the system emitted 80 fewer unmatched starts and matched 13 fewer real attacks. The improvements on generated bends do not establish reliable transcription of every note in real performances. The main remaining problems are crowded voicings, quiet attacks and quick changes over ringing strings. The next comparison should use paired dry guitar and reference MIDI from an actual all-fourths guitar, especially separately picked octaves and six-string chords.

## Browser and timing

An isolated build passed 106 automated checks before publishing. In Chromium we fed a simulated input to the real AudioWorklet and captured messages at a simulated ±12 MIDI port. A stationary D3, G4 bend and B3 slide gave just three note-ons and three releases. Peak excursions were 3, 200 and 497 cents respectively. The local all-fourths example played six three-note chords plus the first chord of the repeat without stuck notes or a new placement worker. We compared the published HTML with the isolated build byte for byte and replayed the same test on Zo. The remote run captured the same three live keys and all 18 demo attacks before the loop repeated. Offline replay across 16 combinations of sample rate, mode and initial offset had no extra or missing demo attacks. We also exercised a saved tuning change, touch settings, transpose, Solo and Exact at desktop and phone widths.

The separate Zo CPU probe measured 4,860 detector calls at 48 kHz. Median was 0.359 ms, p95 0.471 ms and p99 0.622 ms. All fit within a 128-sample period of 2.67 ms on this run. This measures offline computation only. Input capture, the pitch window, attack confirmation, output buffering, actual pickups and hardware MIDI need separate testing. No private takes were used.

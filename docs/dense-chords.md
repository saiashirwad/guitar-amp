# Dense chords and disappearing markers

[Play in all fourths](https://sustain-texoport.zocomputer.io/?tuning=fourths) · [Tested code](https://github.com/saiashirwad/guitar-amp/tree/dd2f769efcbdeee3756aa0aa0cdc7b5a4bf02e67) · [Reproduce the experiments](../scripts/transcription/README.md#dense-chords-and-transient-notes) · [Restore a revision](versions.md#recover-a-version)

On 2026-12-20 we compared the previous Zo release `bc5e724` with `dd2f769` on Zo. The release tag is `research/dense-chords`. All results below use prerecorded or mixed audio. We did not test a player's live input or an interface round trip.

## Why the fretboard flashed

We traced outgoing MIDI bytes and watched the accessible label of the actual canvas in local Chromium. In Solo, a single A2 note appeared first on string 6, fret 5, then on open string 5 when the attack measurement arrived. In Poly, B3 could move from string 3 to 4 and back when a fit made for an isolated note conflicted with the incoming strum. We also found real extra note-ons. On one browser pass the final G3, C4 and F4 produced G4 and D5 as they decayed. In offline replay a short E5 appeared at the next chord boundary on some alignments. Checking only at 200 ms into each beat missed all of these failures.

[The marker change](https://github.com/saiashirwad/guitar-amp/commit/49d385ae0c84b5fec13af6d33404f105bcfd3635) separates what the neck paints from what the MIDI output and session recorder receive. A calibrated Solo estimate waits for an ambiguous pick fit or the first update after 50 ms (85 ms below MIDI 35). A close fit can use the preceding hand position. A Poly marker needs to survive a hop. The ambiguous first string can wait for the other voices or the first update after 55 ms. Held strings have a stronger preference for staying put. Very short notes can sound without leaving a marker. Releases clear immediately. Changing example modes stops the old clip before fetching the new one.

[The replay](../scripts/transcription/demo-audit.ts) decodes both bundled MP3s at 44.1 and 48 kHz with 0, 128, 256 and 384 leading samples. It checks every published position, every MIDI attack within its intended beat and every release through the trailing silence. The fitter processes audio in order. This isolates detector behavior from browser scheduling. There are 16 runs of two short arrangements, with substantial repetition of the same audio.

| All-fourths demo, eight runs each | Matched attacks | Extra MIDI starts | Changes of string while held | Positions outside the reference shape |
|---|---:|---:|---:|---:|
| Solo before | 128 | 0 | 56 | 56 |
| Solo release | 128 | 0 | 0 | 0 |
| Poly before | 144 | 18 | 57 | 58 |
| Poly release | 144 | 0 | 0 | 0 |

## How a quiet string earns a voice

[The verifier](../src/midi/chord-verifier.ts) looks at the existing spectrum before subtracting any partials. It checks magnitudes around each candidate's harmonics and neighboring pitches, and how closely the peaks line up. A small network estimates whether a candidate is a separate note. A sustained note can survive a temporary loss of its fundamental when its upper partials still agree. Near the start of a chord, a second and third harmonic can support a quiet fundamental even when its peak merges with another string. A new voice requires stronger evidence than an established one. The final change lets uncertain, unestablished overtones give up a slot when the detector is crowded.

The model runs in the Poly audio path at effective sample rates of at least 32 kHz for candidates in MIDI 38–81. It reuses the 8192-point transform, reads through 9 kHz, and uses precomputed bin indices and reusable network buffers. The ranker still handles isolated notes and pitches outside that range. There is no new lookahead buffer or network request. This is separate from the earlier chord placement classifier.

[Training](../scripts/transcription/train_voices.py) used P1 and P2 direct inputs from [Guitar-TECHS by Hegel Pedroza, Wallace Abreu, Ryan M. Corey and Iran R. Roman](https://zenodo.org/records/14963133) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We mixed, resampled, detuned and varied the brightness and attack times of plucks for 15,000 examples in standard, all-fourths and drop-D variants. The 233,922 pitch candidates trained a 62–32–12–1 network. Training reached its fixed 42-iteration budget. The demos also use P1 and serve as regressions. Neither GuitarSet nor EGFxSet supplied training examples. We used the results to guide detector development.

## Four, five and six strings

[Previous replay](measurements/dense-bc5e724.json) · [Release replay](measurements/dense-dd2f769.json) · [Previous events](measurements/dense-bc5e724.jsonl) · [Release events](measurements/dense-dd2f769.jsonl)

The [420 cases](../scripts/transcription/dense-check.ts) mix [EGFxSet Clean](https://zenodo.org/records/7044411) direct-input notes. As in the [all-fourths study](fourths.md), the top two strings play a semitone faster to approximate E A D G C F. This cannot reproduce changes in tension or sympathetic ringing. Twelve grips at three transpositions, in both pick directions and on two pickups, give 144 dense strums. Spacing is 3, 5 or 8 ms per string. Each case starts with a fresh tracker at 48 kHz. We also removed an upper octave where possible and replayed thinner versions at the original pick times.

A hit is the first matching MIDI key from that string's scheduled onset until mute at 190 ms. Early, repeated and post-mute starts count as extras. Held keys are sampled 7,168 samples (149.3 ms) after the first scheduled onset. An exact chord requires every reference key and no others. Scores ignore pitch wheel motion and do not require a particular fingering.

| Dense mixes | Previous | Release |
|---|---:|---:|
| Attacks recovered out of 720 | 543 | 669 |
| Extra attacks | 102 | 47 |
| Attack F1 | 79.6% | 93.2% |
| Correct held pitches out of 720 | 478 | 646 |
| Extra held pitches | 41 | 16 |
| Held pitch F1 | 77.2% | 93.5% |
| Exact four-note sets out of 48 | 7 | 35 |
| Exact five-note sets out of 48 | 4 | 27 |
| Exact six-note sets out of 48 | 0 | 17 |
| Starts after mute | 6 | 5 |
| Position changes in display updates | 243 | 180 |

The omitted octave came back in 9 of 132 controls, down from 20. Exact held sets in the 144 thin controls rose from 63 to 132. No keys were left on. The dense cases still include 35 missed upper octaves at the snapshot. Positions can still move as a grip resolves. These counts are display updates before animation-frame coalescing.

## Tradeoffs and counterexamples

- A hand-tuned even-partial rule recovered some octaves on the small study, but a broader variant falsely added the omitted octave in 24 controls. Requiring a model score from a visible peak alone recovered 46 exact held dense sets. Adding support for masked fundamentals brought that to 64 at [c797eb3](https://github.com/saiashirwad/guitar-amp/commit/c797eb3f04b361fc51cb4765b8bc3807531747ab).
- Reclaiming uncertain slots and retaining verified voices brought the count to 79. Reducing the confirmation count for strong new chord voices produced 86 exact held sets, including 24 six-note sets, but increased extra starts from 47 to 56 and reduced exact attack sets from 84 to 79. We kept the longer confirmation for secondary notes.
- In the [earlier 32 calibrated strums](measurements/fourths-bc5e724.json) and [release replay](measurements/fourths-dd2f769.json), exact held sets rose from 22 to 28 with zero extra held pitches. Extra attacks fell from six to two. Median matched-note onset on the neck pickup rose from 59.0 to 64.7 ms and p95 from 101.7 to 138.7 ms. On the bridge, the median stayed at 69.7 ms and p95 fell from 123.7 to 107.3 ms. These distributions include newly recovered late notes. The visual wait adds no MIDI latency.
- On [standard chords and recorded triads](measurements/live-chords-dd2f769.json), exact sets at 240 ms rose from 27 to 43 of 56 chord mixes, with **two** extra pitches versus none previously. All 69 triads were exact at 500 ms, up from 66. The 480 isolated recorded checks stayed at 479 exact at 240 ms. Five files still produced a transient error.
- Zo Node timers covered 4,860 busy 128-sample blocks after two warmup passes of the Poly demo, one timed block per 512 samples. p95 was 0.529 ms before and 0.487 ms after. No timed block exceeded 2.67 ms in either run. These are single runs with scheduling noise. They do not establish a speedup or measure speaker latency.

## Whole performances

We ran the same [24 GuitarSet pickup recordings](midi-live.md#complete-performances). The table shows the 12 accompaniment performances scored in Poly. Both groups have been used in prior research. These are annotated performances by players in standard tuning. F1 combines precision and recall. Position F1 requires the labeled string and fret. Switches here are raw placement estimates, including ones corrected before a marker can appear.

| Six recordings per row | Attack F1 | Pitch F1 | Position F1 | Changes after 100 ms |
|---|---:|---:|---:|---:|
| [Development before](measurements/guitarset-development-bc5e724.json) | 51.46% | 73.65% | 59.40% | 37 |
| [Development release](measurements/guitarset-development-dd2f769.json) | 52.71% | 79.40% | 64.19% | 33 |
| [Other songs before](measurements/guitarset-check-bc5e724.json) | 53.42% | 71.89% | 40.47% | 103 |
| [Other songs release](measurements/guitarset-check-dd2f769.json) | 54.62% | 80.48% | 51.26% | 63 |

On the second group, fewer false attacks improved F1 even though matched attacks fell from 710 to 688 of 1,308. Unplaced voices rose from 6 to 17. Accurate retriggers, fast transitions and the exact location of an ambiguous pitch remain open problems. The [six-string regression](../tests/demo-tracking.test.ts) mixes E2 A2 D3 A3 D4 G4 from the included Solo recording with 8 and 10 ms spacing and removes individual high strings. A separate 3 ms probe without A3 briefly produced a false E3. The next useful dataset would pair real all-fourths rhythm playing with per-string reference audio.

## Release check

[103 tests and isolated build](measurements/dd2f769efcbd-1797756667700.json) · [Earlier 102-test build](measurements/c797eb3f04b3-1797756367320.json)

A local Chromium pass over the built site and the start of each repeat confirmed the expected MIDI keys and positions. The browser traces in the two replay reports use a test MIDI port. Each note row is elapsed milliseconds, status, key and velocity. Each frame row is elapsed milliseconds and the updated canvas label. The clock starts before pressing Play. We also delayed the replacement Poly clip by 800 ms during a Solo-to-Poly switch. The board cleared during loading, showed A3 C4 F4 when playback resumed and cleared on stop. We published the staged files only after these checks, then compared the public HTML and both MP3s byte for byte with the local copies.

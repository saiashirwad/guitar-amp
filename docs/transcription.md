# Can MIDI guitar tell where a note was played?

20 December 2026 · Zo · [live detector 633d4dd](https://github.com/saiashirwad/guitar-amp/tree/633d4dde6beb871b715b40de61dc3a0c9e0773c3/src/midi) · [probe 2b59f8d](https://github.com/saiashirwad/guitar-amp/commit/2b59f8d316d09915ed6dba17f32c165ec46a4513) · [repeat the runs](../scripts/transcription/README.md) · [measurements](measurements/positions-633d4dd.json)

The [live implementation](live-frets.md) follows this earlier study. It includes a [new Poly detector](poly-recovery.md), a separately trained chord model and a [TypeGPU benchmark](typegpu.md). The observations below apply to the original revisions.

**Keep note attacks on the current fast path.** Use the next few tens of milliseconds to estimate a string on isolated notes. Use longer context to recover quiet chord voices and refine the recorded performance. Revising a position must never restart the sound. This is an offline research checkpoint. It changes nothing in the live app.

## A six-note calibration worked surprisingly well

Play E4 on the open high E, B string fret 5, G string fret 9, D string fret 14 or A string fret 19. One pitch gives five possible positions. In the neck-pickup sample the [linked model](https://blog.mgechev.com/2026/12/18/sota-realtime-guitar-tablature/) placed the open high E on B fret 5 at both checkpoints. A pitch-only tab generator can suggest a useful grip while getting the performance wrong.

Stiff strings have partials that run slightly sharp of integer multiples. [Hjerrild and Christensen, ICASSP 2019](https://vbn.aau.dk/ws/files/333801680/icassp_plucking_position_estimation.pdf) model how this stretch increases as the string gets shorter. We tried a simple implementation. Record one open note per string. Take the current Solo estimate, then search ±50 cents and 96 stiffness values against up to 20 harmonics. For each playable string compare fitted stiffness with its open value times `2^(fret/6)`. Choose the closest in log space. The [estimator](../scripts/transcription/stretch.py) receives the detected pitch. Only evaluation and calibration use labels.

| 40 ms of aligned audio | Exact string and fret | Only cases with multiple possible strings | Exact among confident guesses |
|---|---:|---:|---:|
| EGFxSet neck | 101/114 | 92/105 | 39/39 |
| EGFxSet bridge | 110/114 | 101/105 | 73/73 |
| Guitar-TECHS P1 | 85/114 | 76/105 | 47/48 |
| Guitar-TECHS P2 | 102/114 | 93/105 | 71/71 |
| Total | **398/456** | **362/420** | **230/231** |

Each of four setups has its own six open notes. The 456 tests are frets 1–19 only. Across each balanced grid a deterministic rule using only the true pitch can get at most 43 of 114 correct, one per distinct pitch. Solo returned the expected pitch on 479 of the 480 clips including open notes at 40 ms. We kept a suspected label mismatch as an error. EGFxSet neck string 6 fret 9 has peaks near 148 and 296 Hz, closer to D3 than the labeled C♯3.

**Confidence costs coverage.** The exploratory rule accepts only a close match within a factor of 1.25 with a log-error advantage above log(1.35) over the runner-up. It left 225/456 undecided. The thresholds have no independent validation. The result across all guesses at 40, 80, 160 and 240 ms was 398, 385, 388 and 402 respectively. Combining the four open estimates by median reduced the 40 ms count to 384. More audio alone did little.

This is three standard-tuned guitars, two pickup settings on the same Strat and separate calibration for each setup. Calibration and test positions come from the same recording sessions. The [Fretiq preprint](https://arxiv.org/abs/2607.18303) reports a fall from 97.25% shuffled-frame accuracy to 86.53% on held-out sessions. Test a different day, playing strength, pickup, string age and pick position. A 40 ms aligned excerpt excludes alignment, computation and device latency. There is no measured 40 ms live guarantee. This estimator assumes a single, nearly stationary pitch.

## What the linked model adds

[Minko Gechev's post](https://blog.mgechev.com/2026/12/18/sota-realtime-guitar-tablature/) reports 31–43% of the earlier model's false positives at octave or fifth-related intervals. Its successor compares nearby harmonic relationships, separates attacks from decaying energy and keeps individual pitch histories. The [four-domain table](https://github.com/mgechev/guitar-ml/blob/e4de6685b3b5e7c5f43c10e6d41fa183c70c8b2e/README.md#L15-L26) reports frame F1 of 0.772 for tab and 0.829 for pitch with v9 and beam search. The ensemble reaches 0.783 and 0.833. On clean EGDB DI the earlier v6-C still narrowly leads the single v9. These are the author's scores.

We ran the public [browser engine](https://blog.mgechev.com/assets/guitar-ml/onnx_engine.js?rev=5) and [decoder](https://blog.mgechev.com/assets/guitar-ml/beam_decoder.js?rev=5) with the two released ONNX files via ONNX Runtime Web 1.21.0, one WASM thread under Node on Zo. We called the actual live-hop function with two seconds of available history, left-padded when necessary, and reset state per snapshot. This checks its output given a fixed amount of evidence. It omits the browser scheduler, previous decoder decisions and hardware I/O.

| Complete pitch set with no extra notes | Existing Poly | v9 demo | v9 exact six-string positions |
|---|---:|---:|---:|
| 56 mixtures, 80 ms after first note | 9 | 6 | 2 |
| Same mixtures, 240 ms | 15 | 50 | 42 |
| 69 performed major triads, 500 ms after nominal beat¹ | 54 | 68 | 62 |

The controlled mixtures use 14 shapes, two pickup settings and two spacings, simultaneous and 12 ms between successive plucks. Each note comes from a real isolated recording. Natural string interaction is missing. At 240 ms Poly missed 70 target pitches and added two. The demo missed eight and added none. All four true unisons yielded the right pitch set in v9 and **zero** recovered both physical strings. The same model got the exact pitches of only one of four octave pairs. These are snapshots, so they cannot measure false starts or predict the experience of playing fast lines.

¹ [Guitar-TECHS](https://zenodo.org/records/14963133) `Set1_maj` has 77 nominal chord slots. Keep the 69 with one note on each of the top three strings, no other labeled voices, a major triad, and the same pickup labels at 500 and 1000 ms. P1 contributed 30, P2 contributed 39. Most of the gain was on P2 (25 to 38). **Likely training overlap** makes this a diagnostic only. The [loader](https://github.com/mgechev/guitar-ml/blob/e4de6685b3b5e7c5f43c10e6d41fa183c70c8b2e/src/guitar_ml/data/guitartechs.py#L111-L151) matches both tracks among the 312 reported recordings and [training uses cached matches](https://github.com/mgechev/guitar-ml/blob/e4de6685b3b5e7c5f43c10e6d41fa183c70c8b2e/scripts/train_v9_axial.py#L241-L257). No exact cache manifest was available. We found no documented EGFxSet training overlap. [EGSet12](https://zenodo.org/records/11406378) is a different dataset.

On 240 isolated EGFxSet notes, v9 gave 146 exact pitches and 93 exact positions at 80 ms, with 94 silences. At 240 ms those counts were 210, 152 and 29. Restricting to the same 228 fretted notes used by the calibrated estimator gave 143 exact positions at 240 ms. The model had no personal calibration. Its strength here was filling in chords.

## Real-time implications and TypeGPU

The advertised 14.7 ms measures an Apple MPS model pass. The [online replay](https://github.com/mgechev/guitar-ml/blob/e4de6685b3b5e7c5f43c10e6d41fa183c70c8b2e/scripts/benchmark_online_streaming.py#L238-L312) advances five 20 ms frames, yet its latency line adds 40 ms plus 20 ms to mean compute. Treat 143 ms as an estimate. The [demo scheduler](https://blog.mgechev.com/assets/guitar-ml/live_demo.js?rev=5) collects 2,048-sample callbacks, waits 60 ms after inference and uses a penultimate frame from a 320 ms decoding tail. Two seconds of history need no two-second future wait.

On Zo, after five warmups, 480 single-note calls took **268.4 ms median, 273.2 ms p95** including decoding. Raw inference took 266.8 ms median. The 240 ms snapshot would thus be available roughly half a second after the first pluck here, even before scheduling. The [live MIDI engine](../src/midi/engine.ts) drops nonempty detections older than 50 ms. Keep that safety check. A late correction should carry its original sample time and voice ID to a separate transcription stream.

There is currently **no TypeGPU dependency**. [Solo uses Wasm SIMD with JavaScript fallback, Poly uses JavaScript](../src/midi/listener.ts). The [hardware lab](webgpu-research.md) uses raw WebGPU. On the foreground Mac, single-frame correlation took 0.025 ms on SIMD and 0.300 ms on WebGPU. A batch of 32 took 0.7 and 0.4 ms respectively. Those figures do not benchmark inference.

A useful **TypeGPU** experiment would parallelize stiffness and harmonic candidates using the samples already available in a worker. Compare CPU, SIMD and TypeGPU including dispatch and readback. Never collect future notes to fill a batch. For a new model, use the [same GPU device](https://docs.swmansion.com/TypeGPU/api/typegpu/type-aliases/initfromdeviceoptions/) in one worker and [bind GPU buffers to ONNX Runtime](https://onnxruntime.ai/docs/tutorials/web/ep-webgpu.html). The released model embeds its acoustic frontend and contains 70 DynamicQuantizeLinear and 70 MatMulInteger nodes. Neither operator appears in the [demo runtime's WebGPU list](https://github.com/microsoft/onnxruntime/blob/v1.21.0/js/web/docs/webgpu-operators.md). Profile actual fallback and transfers. We did not benchmark TypeGPU or a GPU model on Zo.

## Alternate tunings and expression

The [released decoder](https://blog.mgechev.com/assets/guitar-ml/beam_decoder.js?rev=5) fixes six standard strings and frets 0–19. [Drop D preprocessing](https://github.com/mgechev/guitar-ml/blob/e4de6685b3b5e7c5f43c10e6d41fa183c70c8b2e/scripts/download_gaps_dropd.py#L1-L50) masks string six for tab and discards the low D2 and D♯2. Changing the displayed tuning cannot bring back missing labels. A model trained for arbitrary tunings needs the open pitches and physical range as inputs, a sufficiently wide pitch detector, and matched labels.

The local [synthetic sweep](measurements/tuning-633d4dd.json) used six overtone profiles and four onset alignments at each rate. At 48 kHz Solo correctly identified the first emitted pitch in all 24 trials each for E2, D2, C2 and B1. Median time to a correct estimate grew from 26.7 to 34.7 ms. A1 and B1 tuned 25 cents flat both ended at 0/24. [Extending the detector floors to 53 Hz](measurements/tuning-633d4dd-53hz.json) recovered both at 24/24 for Solo and Poly by the final frame, while Poly initially got A1 right only 8/24 times. Poly frame recall on one B-standard strum fell from 63.5% to 47.2%. Allow a lower search range in Solo only when the guitar requires it. Test low-string evidence separately in Poly.

On the DADGAD synthetic open strum, the normal Poly detector recovered three of six attacks. Removing Focus still recovered three, with frame precision dropping from 93.4% to 80.0%. Repeated fifths and octaves need stronger evidence before candidate rejection. No real retuned guitar or seven-string was evaluated.

## Proposed order of work

1. **Learn the instrument.** Add ordered open pitches in physical string order, capo, fret count, pickup and a sample of each string to the guitar profile. Current [calibration](../src/midi/calibration.ts) retains only a sorted pitch set and playing levels. Offer standard, Drop D, DADGAD, Drop C and custom. Validate with three same-pitch positions and a later session. Refit after a tension or string change. Separate estimated played position from suggested playable alternatives.
2. **Try position tracking silently.** On dry audio before pitch correction or transpose, use the current detector to start a voice and capture velocity. Fit partials in a worker. For each physically possible position, combine the acoustic score with the last credible hand position. Show alternatives or leave a gap when evidence is weak. Test the same pitch on adjacent strings, open strings and repeated picks. Recheck positions against filmed or annotated performances.
3. **Keep expression independent.** Attach a stable string and starting fret to a note plus a continuous cents curve, following the separation in [FretNet](https://arxiv.org/abs/2212.03023). A whole-step bend can stay on one fret. Preserve wider bends, vibrato and releases before snapping. Retain competing slide and bend interpretations when the audio is ambiguous. Current [MIDI channels](../src/midi/notes.ts) follow pitch proximity, so a channel is unreliable as a physical string identifier.
4. **Recover chords without ghost notes.** Keep candidate energy around −12, −7, 0, +7, +12, +19 and +24 semitones, independent attack evidence and per-pitch decay. Distinguish a new pick from a partial moving with an existing note. Compare a small set of plausible fingerings over time, using soft costs for unexplained jumps and stretches. Preserve a second unison only with separate evidence. Compare against the released model in shadow mode. A smaller streaming model trained on cleared data could run alongside the fast detector.
5. **Set the release test.** Score complete phrases on held-out players and fresh sessions, with strums, fingerstyle, palm mutes, quiet bass under melody, actual alternate tunings, double stops, unisons and bends. Measure false starts per minute, missed attacks, pitch and exact string/fret F1, confidence coverage, position changes on held notes, bend error in cents, and p50/p95 note-to-sound delay including physical loopback. Compare on the same audio and timestamps. Keep late analysis out of the audio callback and discard superseded work.

## Data and reproducibility

- [EGFxSet, ISMIR 2022](https://egfxset.github.io/) supplies normalized clean DI. We aligned to the first 3% of clip peak crossing offline and kept original levels. The controlled mixtures start at that crossing with fixed 0.14 gain per voice. Single-note and chord arrays stop at the selected checkpoint. No future samples are passed to inference.
- [Pedroza, Abreu, Corey and Roman, Guitar-TECHS](https://zenodo.org/records/14963133), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We downmixed stereo, selected the first 20 frets in each 23-position sequence, checked nominal pitches against pickup events and aligned single notes by the strongest 5 ms energy rise near the beat. P2's missing open D pickup event retained its sequence label. The separate triad check used full available history up to two seconds. The authors warn of timing offsets. Pickup labels are proxies for performance, unsuitable for latency ground truth.
- [GAPS](https://arxiv.org/abs/2408.08653) includes Drop D scores with unverified performed fingerings. [GOAT](https://github.com/JackJamesLoth/GOAT-Dataset) offers nonstandard material by request. Prioritize independently verified string labels.
- [Upstream revision e4de668](https://github.com/mgechev/guitar-ml/tree/e4de6685b3b5e7c5f43c10e6d41fa183c70c8b2e) supplies model and training context. The [probe](../scripts/transcription/shadow.mjs) pins the actual browser asset hashes separately. We could not confirm redistribution terms for the v9 weights. The repository contains our experiments and aggregates only. No private takes, remote Home access, app build changes or deployment were required.

# MIDI guitar on a live input

20 December 2026 · [Play](https://sustain-texoport.zocomputer.io/) · [Release 97fb999](https://github.com/saiashirwad/guitar-amp/tree/97fb999f22677dd4c470657898d1ff06a842ac06) · [Reproduce the measurements](../scripts/transcription/README.md#whole-performances)

The instrument opens directly in MIDI mode. Pick **Solo** for melodies or **Poly** for chords. Select the tuning above the neck, then **Learn strings** with a clean guitar connected. Pluck and mute the indicated string at each step. Save the profile. Relearn older profiles to use the new calibration. The app preserves existing settings until you save.

## What the neck means

The left label follows the incoming pitch. The number in each marker is the fret relative to the capo. A solid marker indicates one playable position or a close match to the string measurement. Outlined positions are guesses. Identical pitches on different strings, slides, bends, harmonics and overlapping tones remain ambiguous on a mono input. Pitch correction and transpose apply to the instrument output.

The live page has one playing surface. We removed the amp controls, tab history, on-screen piano, note cards, scenery, waveform, duplicate note list and tone and room sliders. The tuning and instrument controls, output routing, guitar profiles, demo switch and opt-in sessions remain. The [earlier build](https://github.com/saiashirwad/guitar-amp/tree/research/live-frets) retains the full previous interface. The listening lab and TypeGPU benchmark remain separate.

## Real-time changes

- [The listener](../src/midi/listener.ts) rejects new pitches beyond the configured open strings and last fret. Continuing bends can cross those limits. The [solo tracker](../src/midi/solo.ts) favors a strong period near a moving pitch and rejects marginal jumps during note decay. Changes under 20% of recent peak level can require five hops to confirm, adding up to about 21 ms at 48 kHz. A distinct new attack after silence resets the peak.
- [Poly](../src/midi/focus.ts) can carry an existing note through a short gap. A carried pitch cannot confirm a new note. On the first six rhythm performances, the bridge change alone removed 258 unmatched starts and lost 20 correctly matched starts. The range check removed another 40 unmatched starts. Closely spaced harmonics and fast strums still cause extra notes and omissions.
- The [MIDI receiver](../src/midi/engine.ts) renders sound first and forwards the same velocity-gated input to [live fingering](../src/midi/live-frets.ts). Both paths use [closest-pair voice matching](../src/midi/notes.ts). Releases clear markers without a worker round trip. The earlier neural chord experiment remains available for offline study. It no longer contributes any notes to the live display or new session logs.
- The neck assigns each physical string at most once. Lifting a finger leaves the other mapped strings in place. New attacks can revise a grip when the notes would otherwise conflict. For uncalibrated Solo playing a soft preference for fret seven and the previous hand position reduces the tendency to put every phrase near the nut. An initial pitch with an open-string match prefers open. This is a heuristic.
- The [string lesson](../src/midi/string-lesson.ts) takes five fits across the same 160 ms calibration pluck, drops the extremes and averages in log space. With fewer than three valid observations it falls back to the original early-window method. During performance the [worker](../src/midi/pick-fit.ts) analyzes an isolated pick from the first 40 ms of dry audio, or 80 ms below B1. Uncalibrated setups skip this worker. Replies are matched to a unique pick and discarded on release, repick, overlap, substantial bending or a stale result. A provisional dot may move once a fit arrives.

## Complete performances

[Development results](measurements/guitarset-development-97fb999.json) · [Separate songs](measurements/guitarset-check-97fb999.json) · [Early development run](measurements/guitarset-initial.json)

We used 24 full mono pickup mixes with 3,813 labeled notes from [GuitarSet 1.1.0](https://zenodo.org/records/3371780) by Q. Xi, R. Bittner, J. Pauwels, X. Ye and J. P. Bello under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [preparation script](../scripts/transcription/performances.py) resamples audio to 48 kHz, retains recorded gain, rounds note labels and derives frets from the annotated strings. Six players each contribute a solo and accompaniment on two songs. The second group used different songs by the same players after parameter selection. No per-guitar calibration, personal sessions or ground-truth fingerings entered detection.

| Set | Mode | Labeled notes | MIDI starts | Matched starts | Attack F1 | Pitch F1 | String + fret F1 |
|---|---|---:|---:|---:|---:|---:|---:|
| Development | Solo | 504 | 576 | 400 | 0.741 | 0.750 | 0.399 |
| Development | Poly | 1,471 | 1,341 | 721 | 0.513 | 0.737 | 0.590 |
| Separate songs | Solo | 530 | 600 | 436 | 0.772 | 0.702 | 0.307 |
| Separate songs | Poly | 1,308 | 1,353 | 711 | 0.534 | 0.719 | 0.406 |

[Scoring](../scripts/transcription/score-performances.ts) feeds 128-sample blocks and counts actual note-on messages in Bend mode. Each attack matches one unused reference with the same MIDI key, from 50 ms early to 120 ms late. Frame scores compare all active pitches or string/fret pairs every 512 samples, with a fixed 20 ms Solo or 60 ms Poly alignment. F1 equals twice the matches divided by predictions plus targets. It penalizes both misses and extras. The per-frame position score checks the original fret while the pitch score follows the bend. These are engineering checks against rounded annotations. The attack tolerance and alignment constants do not measure device latency.

On the first 12 songs, the early detector scored 0.615 Solo and 0.474 Poly attack F1. The early run already used the new display harness. This comparison isolates detector changes. The older UI had a different path for positions. On the separate songs there were no simultaneous duplicate strings and no stuck notes after 500 ms of silence. Poly still had six unplaced note observations and 110 changes of string on a held voice older than 100 ms. The time-aligned text traces also show chord voices disappearing early and a melody moving to a different position with the right pitch. A plausible suggested grip can differ substantially from what the player actually did.

## Isolated and chord checks

[Calibrated plucks](measurements/strings-97fb999.json) · [Earlier plucks](measurements/strings-4226ce4.json) · [Live chords](measurements/live-chords-97fb999.json) · [Source recordings and preparation](transcription.md)

With six open plucks per setup, the 22-fret search found the exact position on **411/456** clean fretted notes at 80 ms, up from 398. The confident subset was 241/241. Hum and hiss reduced the overall count to 344/456 and the confident count to 174/175. The noisy P1 subset lost five matches while the neck pickup gained seven. These are same-session isolated attacks across four setups on three guitars. The score uses the new lesson and an ideal sample-clock handoff between ports. It cannot predict how well a different instrument or a full song will track.

On 69 recorded major triads, the live tracker recovered the entire pitch set and all positions on 66 clips at 500 ms into the beat. On 56 controlled mixtures at 240 ms, 25 had all pitches and only eight had every position. Requiring a much larger penalty for changing held positions reduced movement but dropped the triad result to 56. A smaller penalty retained 66. Across both groups every release cleared after silence. The separate song results above are the stronger check for real playing.

## Release verification on Zo

The [clean checkpoint](measurements/97fb999f2267-1797746174071.json) passed 86 tests. A Chromium run on the MIDI-only page routed 16 synthetic plucks to a test MIDI port, with all expected pitches, 16 note-offs and 16 returns to an empty neck. On the final build we simulated six recorded open strings through a browser input. The saved calibration distinguished high E open and B fret 5, both E4. Silence between buffers initially stalled calibration in a graph with no active channels. Feeding those blocks as zeroes fixed the issue and the same test passed again. Desktop and mobile checks covered demo transport, instrument selection, tuning and clear-on-stop.

The [deployed benchmark](benchmarks/zo-midi-97fb999.json) verified 16/16 pitches on each buffer setting. Median graph onset was 14.73 ms with the minimum requested buffer and 18.71 ms with interactive buffering. These synthetic timings exclude interface and device delay. A separate direct output tap picked up reverb tails and gave invalid near-zero timing readings. Its note messages were useful, and its timing estimates were discarded. This browser offered no WebGPU adapter. The live path uses CPU processing. [TypeGPU timing methods](typegpu.md) remain available for other devices.

No physical interface or retuned guitar was connected on Zo. The next useful evidence is repeated playing on the same calibrated rig across days, especially voicings with identical pitches on different strings.

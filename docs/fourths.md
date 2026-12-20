# All fourths on MIDI guitar

[Play on Zo](https://sustain-texoport.zocomputer.io/?tuning=fourths) · [Tested revision bc5e724](https://github.com/saiashirwad/guitar-amp/tree/bc5e7245e1673287726869891e740e78f18afc41) · [99 checks](measurements/bc5e7245e167-1797747285716.json) · [Previous release](midi-live.md)

## Play

New profiles use **E2 A2 D3 G3 C4 F4**, from the thickest string to the thinnest. This is [Tom Quayle's all-fourths tuning](https://www.youtube.com/watch?v=VNrgQ0yqQbU). Moving up one string always adds five semitones. Try an open high F and then the fifth fret of the C string. Both should sound F4. The MIDI pitch alone cannot tell which one you picked.

- Press play on **All fourths**. **Solo** plays the six open strings and a melody. Switching to **Poly** plays a progression of three-note grips. The two examples feed recorded plucks through the live audio path. The app receives no note list. It uses [six string measurements](../src/fourths-strings.json) from that recording when the setup matches and keeps them separate from live calibration.
- Choose **Connect guitar**, select your clean input, and click the tuning name over the neck. Set the pickup, capo and fret count. Pick one open string at a time. The highlighted target and cents are measured before MIDI pitch correction. Within three cents the panel says **In tune**. The meter assumes A4 = 440 Hz. It does not change the tuning of the incoming signal.
- Choose **Learn strings**. Mute briefly, pick the requested string, let it ring, then mute before the next prompt. Work from string 6 to 1. Save when all six pass. **Touch** separately learns gain and playing dynamics. Use another profile for a different pickup or instrument.
- The link reuses an existing all-fourths profile or creates a separate one from the current touch settings. **Save** persists the selection in this browser. Profiles that predate tuning support still load as standard. Changing a string, tuning, pickup or capo clears the old string measurements in the draft.

The cents check uses a dedicated monophonic listener and an interpolated spectral peak over 120 ms of unscaled input. It runs only in the open Strings panel between lessons. That window adds no buffering to MIDI. Solo preserves small pitch motion and allows two cents of overshoot at the MIDI wheel limit in Bend. The live fretboard still estimates ambiguous locations. The worker can revise them after an isolated pick.

## Controlled replay on Zo

[Baseline bf959cf](measurements/fourths-bf959cf.json) · [After detector changes](measurements/fourths-1c3c379.json) · [After mute handling](measurements/fourths-d3e933c.json) · [Release totals](measurements/fourths-bc5e724.json) · [Attack log](measurements/fourths-bc5e724.jsonl)

The [replay](../scripts/transcription/fourths-check.ts) used the neck and bridge pickups of [EGFxSet Clean](https://zenodo.org/records/7044411). We raised the two treble strings by one semitone by playing their recordings faster. A physically retuned guitar changes string tension, stiffness and resonance. These clips cannot measure those changes. The test reuses isolated plucks, sums strings with a 5 ms stagger, and omits sympathetic ringing and player noise between notes. We used these examples during development. Treat the results as repeatable engineering checks.

The device rate was 48 kHz with 128-sample blocks and Bend enabled. An attack counts once if its MIDI key matches a target during the note interval. Duplicate and post-mute starts count as extras. Snapshot scores use sounding MIDI keys, ignoring pitch wheel motion. Attack delays exclude hardware I/O and browser scheduling. The offline fitter receives audio in deterministic order.

| Check | Baseline | Release |
|---|---:|---:|
| Isolated fretted keys at 80 ms | 227/228 | 227/228 |
| Isolated string and fret at 80 ms, after learning | 218/228 | 218/228 |
| Melody attacks, one pluck every 160 ms | 54/64 | 64/64 |
| Extra melody attacks | 0 | 0 |
| Chord tones held at 150 ms | 93/112 | 97/112 |
| Extra tones held at 150 ms | 9 | 0 |
| Complete chord pitch sets at 150 ms | 14/32 | 22/32 |
| Chord attacks over the entire clips | 102/112 | 103/112 |
| Extra chord attacks including releases | 31 | 6 |
| Starts after mute | 10 | 1 |

Learning used only the open strings. Without learning, 77 of 228 isolated positions matched. With learning, 218 matched on this same guitar across its two pickup conditions. The one wrong isolated MIDI label was neck pickup, string 6, fret 9. We left it in the denominator. Both pickups had a median successful isolated attack of 16 ms. For the melody it was 21.3 ms. For chord voices it was 59 ms on neck and 69.7 ms on bridge. Among these tests, no note or marker remained after 500 ms of silence.

### Remaining errors

At 150 ms, all four dyads and all 16 triads matched, along with two of eight four-note grips and zero of four six-string grips. For example, an E3 A3 C4 A4 voicing often lost A4. Its fundamental coincides with A3's second partial. The largest grip doubles both F and C. The tracker errs toward leaving a weak voice out. Adding octaves whenever a lower note is present would bring back false triggers. A useful next test is a continuous take on a physically retuned guitar, alternating isolated notes, octaves, quiet upper chord tones and hard mutes on the same pickup.

### What changed

- Solo now accepts a smaller treble rise when loudness rebounds and periodicity breaks. It also checks shorter periods during high bends. A sweep from zero to eight cents of bend headroom found two cents was the smallest tested allowance that passed both high F6 to G6 regression cases. A wider allowance missed more labeled attacks on the development songs.
- Poly discounts a high candidate when a strong lower peak still explains it as a second or third partial. A check on the most recent 384 samples releases a muted chord before old FFT energy can promote its overtones. Median last note-off after the controlled mute fell from 66 to 12.7 ms on both pickups.
- If another voice confirms within 80 ms of a fitted note, its partials may have contaminated the first measurement. Reconsidering that fit raised calibrated chord position hits from 92 to 97 out of 112. Older arpeggio fits remain intact. None of these checks waits for additional audio before sending the first note.

## Cross-checks

[Development](measurements/guitarset-development-bc5e724.json) · [Second set](measurements/guitarset-check-bc5e724.json) · [Standard chords](measurements/live-chords-bc5e724.json) · [Prior protocol and dataset credits](midi-live.md)

We replayed 24 complete standard-tuning GuitarSet performances. The second group was also inspected while choosing the bend tolerance, so it is a regression check. Compared with 97fb999 on that group, Solo attack F1 moved from 0.7717 to 0.7745 and pitch F1 held at 0.7018. Poly attack F1 moved from 0.5344 to 0.5342, pitch F1 from 0.7190 to 0.7189 and position F1 from 0.4058 to 0.4047. Gains on the constructed chords did not carry over to a clear gain on full songs. Both groups had zero string collisions and no stuck voices.

On Zo, Chromium received a simulated interface with recorded input through the real AudioWorklet. The high E registered 97 cents flat against F. After shifting the clip and learning the six strings, open F4 and C-string fret 5 resolved separately. Poly registered the open G3 C4 F4 triad. We verified Save and reload, a legacy profile, the public demo switch, and byte equality of the published files. Physical guitar, interface latency and speaker output remain unmeasured.

[Reproduce the probes and demos](../scripts/transcription/README.md#all-fourths) · [Recording credits](riffs.md#all-fourths) · [Restore an earlier revision](versions.md#recover-a-version)

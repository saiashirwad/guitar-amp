# Live frets and MIDI guitar

20 December 2026 · [Play on Zo](https://sustain-texoport.zocomputer.io/#midi) · [Source at 4226ce4](https://github.com/saiashirwad/guitar-amp/tree/4226ce4e4f55057458bcafd49ead4446eaca67f9) · [Study](transcription.md) · [TypeGPU](typegpu.md)

**Historical release.** See [current MIDI tracking](midi-live.md) for the single live fretboard. The controls and chord model below describe 4226ce4.

## Playing

- Try **Blues lead** in Solo, then choose **A major** and switch to Poly. **Frets** follows the original guitar input. **Tab** keeps the latest 64 columns. Stop playing and select a column or use the arrow keys to inspect it. Escape resumes following. **Keys** returns to the playable piano. The note tiles above show the instrument output after pitch correction and transposition.
- Choose **Standard** above the neck to set the tuning, pickup, capo and fret count. The setup supports six through eight strings. You can edit any open note, including custom or reentrant tunings. String 1 is the top line, usually the thinnest string. Enter open pitches without the capo. A displayed fret 0 is open at the capo.
- Connect clean guitar audio. Under **Strings**, choose **Learn strings**, briefly mute, pluck the indicated string and let it ring. Mute between strings. Choose **Save** after the last one. Each profile keeps one calibration in this browser. Set up separate profiles for different pickups or tunings. Changing tuning, pickup, string count or capo clears the calibration in the draft. Cancel restores the saved profile. The Touch page still controls levels and velocity.
- Solid dots indicate a close acoustic match or a single physically possible position. Outlines are suggestions. The readout offers alternatives for a single note. Amber marks extra chord estimates in the transcription only. A bend stays on its original fret with cents relative to the starting MIDI note. A maximum excursion over 48 cents marks the recent tab with an arrow. A smooth slide can resemble a bend.
- Play the open high E, B string at fret 5, then G string at fret 9. All three should output E4. If many positions are uncertain, try a cleaner input and a new calibration. Uncalibrated playing can still give a usable suggested fingering. Do not rely on it as a record of exact hand placement.

## Architecture

The [listener](../src/midi/listener.ts) still sends immediate notes to the synth. The [AudioWorklet](../src/amp/processor.ts) also sends 512-sample dry blocks and timestamped detections directly to a dedicated worker via a MessageChannel. Disabling MIDI or changing sources stops that worker. Analysis stays in the browser. Recording remains separately opt-in.

The [worker](../src/midi/transcription.ts) tracks attack pitch, current pitch, ID and velocity. A calibrated isolated pluck gets a [partial stretch fit](../src/midi/stretch.ts) after 40 ms of audio, or 80 ms for pitches below B1. The [position search](../src/midi/fingering.ts) keeps 32 possible assignments at each step, enforcing one voice per string with soft costs for stretches, position shifts and crossings. Pitch and position can change at different times. MIDI channel numbers never imply a particular string.

The [small neural model](../src/midi/chord.ts) scores possible notes in 128 ms windows. It uses normalized energy around harmonics, subharmonics and nearby semitones. Its 23 inputs feed two hidden layers of 36 and 16 units. A worker considers adding a note only while at least two live voices agree with it, after the initial pick transient, and with support on two successive passes. It cannot start an audible note or suppress your playing. The original v9 weights and browser code are absent from the product.

The first prototype accepted a second voice on 305 of 480 isolated clips at some point during the attack. Requiring established polyphony removed those false additions in this test. A retrain used 26,000 mixtures of synthesized partials and individual direct-input recordings from players 1 and 2 of [Guitar-TECHS](https://zenodo.org/records/14963133) by Hegel Pedroza, Wallace Abreu, Ryan M. Corey and Iran R. Roman, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We extracted note windows, normalized levels and mixed adjacent-string grips and random pitches at varying gains with added noise. The compact weights ship in the inline worker.

## Zo verification

The [isolated rebuild](measurements/4226ce4e4f55-1797743871373.json) passed all 75 tests. All stored amp output lines match [90e1a26](measurements/90e1a265f5c8-1797414814534.json). The [software GPU benchmark](benchmarks/zo-frets-typegpu.json) confirmed 16/16 pitches in each timing pass. The [CPU-only run](benchmarks/zo-frets-cpu.json) returned the expected missing-adapter warning. These runs measure processing under test conditions. A physical input-to-headphones measurement is still needed.

A Chromium test with an injected MediaStream learned six EGFxSet neck pickup samples. A temporary paired browser recorded two E4s from two separate recordings. In the saved take the worker put the first on string 1 fret 0 and the second on string 2 fret 5. Both were confident. The take recorded two MIDI notes and the local replay found two. We also checked eight-string capo settings across reload, the mobile settings layout and the demo on the public site.

### Isolated positions

[Streaming test](measurements/strings-4226ce4.json) with the actual calibration code and 128-sample inputs, scoring the latest worker output by 80 ms after onset. Each setup used six open calibration notes. Test notes cover frets 1–19 with the default 22-fret search.

| Input | Correct anchor pitch | Correct string and fret | Confident and correct / confident |
|---|---:|---:|---:|
| EGFxSet neck | 113/114 | 101/114 | 41/41 |
| EGFxSet bridge | 113/114 | 109/114 | 71/71 |
| Guitar-TECHS P1 | 114/114 | 90/114 | 50/50 |
| Guitar-TECHS P2 | 113/114 | 98/114 | 68/68 |
| Total | 453/456 | **398/456** | **230/230** |
| With added hum and hiss | 454/456 | 342/456 | 164/165 |

The clean confidence rule abstained on 226 examples. Confidence depends on input quality, with the largest noise penalty on the quietest player. Three guitars, same-session calibration and isolated attacks cannot establish real-world accuracy. Alternate tuning and low-range checks are synthetic. Test on later sessions with real retuned instruments.

### Chords

[Audible tracker study](poly-recovery.md) · [before](measurements/poly-f6b4d33.json) · [after](measurements/poly-4226ce4.json) · [complete worker](measurements/chords-4226ce4.json) · [classifier alone](measurements/classifier-4226ce4.jsonl)

| Exact match | Earlier Poly pitches | New Poly pitches | Tab pitches | Physical tab |
|---|---:|---:|---:|---:|
| Mixed chords by 240 ms | 15/56 | 25/56 | 29/56 | 11/56 |
| Recorded major triads by 500 ms into beat | 54/69 | 66/69 | 68/69 | 68/69 |

The worker added 14 target pitches on the mixtures with the same two extras at the checkpoint. It added no false pitches of its own across the isolated clips and mixtures, and a false inference occurred at some point on two recorded triads. Missed, transient and extra live pitches are still possible. A pitch set counts unisons once. Full tab requires the correct fret on every string, including mutes. The mixed-chord result is a reminder that hearing the chord and placing the fingers are different problems.

These clips informed development. The performed triads share players and instruments with the single-note training data. They were filtered for stable major-triad labels. The mixtures combine isolated plucks from one Strat in controlled timings. Treat the results as regression checks. No personal sessions were used for training or evaluation.

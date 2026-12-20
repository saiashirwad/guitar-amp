# MIDI guitar

[Play on Zo](https://sustain-texoport.zocomputer.io/) · [All fourths](https://sustain-texoport.zocomputer.io/?tuning=fourths) · [Tracking results](docs/dense-chords.md) · [Research archive](docs/README.md) · [Version history](docs/versions.md)

Pick an instrument, then press play for a [recorded guitar clip](docs/riffs.md) or connect your interface. MIDI starts automatically. **Solo** follows one dominant pitch. **Poly** follows chords. Use a clean, direct guitar signal.

New profiles start in **All fourths** (E2 A2 D3 G3 C4 F4). The [direct link](https://sustain-texoport.zocomputer.io/?tuning=fourths) keeps an existing standard profile separate. Play **All fourths** and switch between Solo and Poly to try a melody and a chord progression.

Click the tuning name to set the tuning, string count, pickup, capo and frets. With a live input, pick one open string to see how flat or sharp it is. For better placement, connect a guitar and choose **Learn strings**. Mute briefly, then pick the indicated open string and let it ring. Mute between strings. Choose **Save**. Use separate profiles for changes in guitar, pickup or tuning. Run the lesson again to benefit from the updated calibration.

The neck shows only the current input. An ambiguous marker can wait briefly for a string estimate while the MIDI note plays. A solid marker indicates a confident position. An outline is a suggested fingering. The number is the fret relative to the capo. The note at left follows the pitch as you bend. A mono pickup can leave several plausible positions, especially in dense chords.

- **Snap** rounds pitches to semitones. **Bend** centers each attack and follows subsequent motion. **Exact** follows the fractional pitch. Transposition shifts the instrument by up to two octaves. Press the semitone value to reset. The fretboard stays in the guitar's original register.
- **MIDI out** sends notes to an optional browser-visible port on channels 1–8 with independent pitch bends. Set the receiver to a ±2 semitone range. Mute internal playback for external instruments alone.
- The [benchmark](https://sustain-texoport.zocomputer.io/bench/) measures audio graph delay independently of device buffers. Keep the tab visible.

## Guitar input

For live playing, connect the guitar to a high-impedance instrument input. Use wired headphones, turn off interface direct monitoring and start with low output volume. Select **Connect guitar**, allow audio input, then select the interface and channel. For mono sources either channel uses the single available signal. Output follows the browser's default device. Use the same interface for playback when possible. Hardware, OS and browser buffers determine round-trip latency.

For each guitar, click the sliders beside **Connect guitar**, add a profile and click **Calibrate**. Mute for two seconds, pick soft single notes for three seconds, then pick hard single notes for three seconds. Let each note ring. The solo tracker checks sustained pitches and sets gain, touch and the faint-note threshold. Set **Touch sensitivity** higher to get more instrument response from soft playing. Increase **Ignore faint notes** if unused strings still trigger notes. Save, then select your profile from the same panel when you switch guitars. Profiles and measured pitch and velocity summaries are saved in this browser. The calibration itself keeps no audio. A running session recorder can still capture those eight seconds. Input gain affects live input only. Both MIDI sensitivity controls can be auditioned with the demo.

## Saving sessions

Open **Sessions**, pair using the private code from `node server/index.ts pair` on the host, then choose **Record live sessions**. This browser will automatically save the selected live input whenever connected until you turn recording off. Press **M** while playing to mark a suspected misfire. Stop and wait for **Saving…** to clear. Use **Sessions** to play the dry signal or delete takes. See [session review](docs/sessions.md) for replay, privacy and storage details.

## Development

Use Node 26 and FFmpeg. Run `npm ci`, `npm test` and `npm run dev`. Use localhost or HTTPS for live input. Audio processing runs locally. Only armed live sessions send selected input to the paired server.

`npm run build` bundles the standalone page including its worklet, bowed instruments and one demo. Serve the built directory over HTTP for the additional recordings. `npm run publish:lab` also builds the listening lab. [Recorded transcription tests](scripts/transcription/README.md#whole-performances) include a separate song check and local string-by-string inspection.

The earlier amp UI is available at [research/live-frets](https://github.com/saiashirwad/guitar-amp/tree/research/live-frets). Its [signal processing experiments](docs/tones.md) remain available in the listening lab. The live input node runs without an amplifier or raw monitor.

## Research and listening tools

- [Browser benchmark](https://sustain-texoport.zocomputer.io/bench/) compares two audio buffers, JavaScript, workers, scalar and SIMD WebAssembly, two WebGPU pitch shaders and [TypeGPU string identification](docs/typegpu.md). [Results and methodology](docs/webgpu-research.md) include the Apple Metal hardware run and a software-rendered comparison.
- `npm run lab` with FFmpeg generates a self-contained `lab/index.html` and `lab/metrics.json`. Open it directly to hear recorded and synthetic guitar, switch between amps, and inspect spectra, waveforms, timing and pitch. `npm run build` serves the benchmark under `dist/bench/` and builds the amp. Use `npm run publish:lab` after building to include the lab under `dist/lab/`.
- [Solo tracking notes](docs/tracking.md) cover pick detection, vibrato, benchmark conditions and how to regenerate the SIMD kernel. Set an audio interface to clean direct output for testing.

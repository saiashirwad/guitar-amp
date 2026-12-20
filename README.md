# Guitar amp

[Version history, evidence and recovery instructions](docs/versions.md)

[Research archive and reproducible comparisons](docs/README.md)

Open the built `dist/index.html` directly in Chrome, or run `npm ci && npm run dev` with Node 26. Use localhost or HTTPS for live input. The app processes audio locally. Optional session recording uploads the selected input to the paired Zo server.

Use **Dry** to hear the unprocessed input and **Amp** to return to the selected tone during demo playback or live monitoring. The demo uses the original level for Dry and a 0.35 input trim for the amp. Both share the master volume.

Press play to loop the [dry guitar recording](public/guitar.txt). Switch tones with the arrows or the preset name. Drag a knob up or down, hold Shift for fine adjustment, or use arrow keys. Double-click restores one knob. Save stores a copy in the current browser.

For live playing, connect the guitar to a high-impedance instrument input. Use wired headphones, turn off interface direct monitoring and start with low output volume. Select **Connect guitar**, allow audio input, then select the interface and channel. For mono sources either channel uses the single available signal. Output follows the browser's default device. Use the same interface for playback when possible. Hardware, OS and browser buffers determine round-trip latency.

For each guitar, click the sliders beside **Connect guitar**, add a profile and click **Calibrate**. Mute for two seconds, pick soft single notes for three seconds, then pick hard single notes for three seconds. Let each note ring. The solo tracker checks sustained pitches and sets gain, touch and the faint-note threshold. Set **Touch sensitivity** higher to get more instrument response from soft playing. Increase **Ignore faint notes** if unused strings still trigger notes. Save, then select your profile from the same panel when you switch guitars. Profiles and measured pitch and velocity summaries are saved in this browser. The calibration itself keeps no audio. A running session recorder can still capture those eight seconds. Input gain affects live input only. Both MIDI sensitivity controls can be auditioned with the demo.

## Saving sessions

Open **Sessions**, pair using the private code from `node server/index.ts pair` on the host, then choose **Record live sessions**. This browser will automatically save the selected live input whenever connected until you turn recording off. Press **M** while playing to mark a suspected misfire. Stop and wait for **Saving…** to clear. Use **Sessions** to play the dry signal or delete takes. See [session review](docs/sessions.md) for replay, privacy and storage details.

## Playing instruments

Open [MIDI mode](https://sustain-texoport.zocomputer.io/#midi) or select **MIDI** beside Dry and Amp. Use the arrows or the instrument name to change sounds. Try the keyboard, connect a guitar or choose one of the [example clips](docs/riffs.md). Serve the built directory over HTTP to use the additional clips. The original demo and [bowed strings](docs/strings.md) are embedded.

- **Solo** follows one dominant pitch and suppresses brief jumps. Click it to switch to **Poly** for sustained chords. The tracker estimates up to one pitch per string from a mono input, with six to eight strings. Distortion, overlapping octaves, string noise and very fast changes can cause errors. Use a clean direct signal when possible.
- **Frets** shows the incoming notes on the neck. **Tab** lets you inspect the last 64 columns. **Keys** shows the playable keyboard. Solid dots mark confident positions, outlines show possible fingerings and amber notes are additional chord estimates that only appear in the transcription.
- Select **Standard** above the neck to change tuning, capo, fret count and pickup. For better string identification, connect a clean guitar, choose **Learn strings**, mute briefly, pick each indicated open string and **Save**. Use a separate profile for each guitar, tuning and pickup. [Instructions and accuracy checks](docs/live-frets.md).
- **Snap** rounds notes to semitones. **Bend** centers the attack and follows subsequent bends. **Exact** uses the fractional pitch estimate. The plus and minus keys shift the instrument by up to two octaves. Press the semitone value to reset. These controls change the instrument, leaving the guitar input untouched.
- **MIDI out** optionally sends notes to a browser-visible port on channels 1–8 with independent pitch bends. Configure a ±2 semitone range on the receiver. Mute the internal playback if you only want the external instrument.
- Solo checks the latest input every 256 samples. Poly uses a 4,096-sample window at 512-sample steps. Both run in the AudioWorklet. Note confirmation trades some response time for fewer stray triggers. Keep the tab in the foreground. Run `npm test` with FFmpeg installed to include all recording checks.

## Developing tones

- Read [the lead references](docs/tones.md). Pick one recording or era and document the sources, what you hear, and what remains uncertain.
- Add a named entry in [presets](src/amp/presets.ts). Knobs run from 0 to 100 in the declared control order. The voice sets pre-drive bass cutoff in Hz, mid gain in dB and center in Hz, speaker rolloff in Hz, delay in ms, clipping bias and output trim in dB.
- For more than a voicing change, extend [the mono sample processor](src/amp/model.ts). Keep it independent of the DOM. It models asymmetric preamp saturation and power-stage drive at four times the input rate, followed by speaker filters, two short reflections and a damped echo. Four voices use a [measured cabinet impulse](scripts/ir/README.md), with parametric responses for the remaining voices. The [worklet](src/amp/processor.ts) crossfades changes over 18 ms. A change restarts the delay history.
- Run `npm test` to check harmonics, spectral balance, decay and simulated plucks. Run `npm run render` with FFmpeg installed to export all presets from the same DI to `renders/`. Aim near −18 dBFS RMS on this clip, compare by ear at matched levels, and add a regression test for each distinctive behavior. The clip is a single pickup and performance. Also check a real interface before treating a tone as validated for stage use.
- Run `npm run build` to type-check and bundle the standalone page with the demo and worklet embedded.

[Toneword](https://github.com/Manzanita-Research/toneword) inspired the descriptive controls that affect several filters at once. [Finger Orchestra](https://github.com/saiashirwad/finger-orchestra) inspired the strike-position weighting in the synthetic test fixture. Live processing uses Web Audio to avoid GPU readback and scheduling buffers.


## Research and listening tools

- [Browser benchmark](https://sustain-texoport.zocomputer.io/bench/) compares two audio buffers, JavaScript, workers, scalar and SIMD WebAssembly, two WebGPU pitch shaders and [TypeGPU string identification](docs/typegpu.md). [Results and methodology](docs/webgpu-research.md) include the Apple Metal hardware run and a software-rendered comparison.
- `npm run lab` with FFmpeg generates a self-contained `lab/index.html` and `lab/metrics.json`. Open it directly to hear recorded and synthetic guitar, switch between amps, and inspect spectra, waveforms, timing and pitch. `npm run build` serves the benchmark under `dist/bench/` and builds the amp. Use `npm run publish:lab` after building to include the lab under `dist/lab/`.
- [Solo tracking notes](docs/tracking.md) cover pick detection, vibrato, benchmark conditions and how to regenerate the SIMD kernel. Set an audio interface to clean direct output for testing.

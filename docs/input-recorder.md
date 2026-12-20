# Recording an input for review

[Open the recorder](https://sustain-texoport.zocomputer.io/record/) · [Source at fe9b165](https://github.com/saiashirwad/guitar-amp/tree/fe9b165c845017cb77689a98c88b79dde3f712f5/src/record) · [Session storage and access](sessions.md#storage-and-access)

The player reported that bypassing delay and the other onboard effects on a NUX Mighty Air made live tracking work well. We left the MIDI guitar app at `bc32397`. This is a report from one setup. It does not isolate a particular effect, pickup or detector failure.

Use **Enable input** and check the device name. Select the channel whose meter responds to the guitar. The recorder prefers an input labeled NUX or Mighty Air on first connection. It requests that the browser disable echo cancellation, automatic gain control and noise suppression. Any processing already in the amp's USB signal stays in the recording. The page adds no gain or effects and does not play back the live input.

**Record** captures one channel for up to five minutes. **Stop** releases the input and opens a local preview. **Download WAV** produces a mono 32-bit floating-point WAV. **Save to Zo** uses the existing paired session service. The browser asks for the private pairing code when needed. A completed upload appears in Sessions on the main site, where it can be played or deleted. Neither enabling the input nor making a local take arms background recording. Leaving the page loses unsaved audio. If an upload is interrupted, keep the page open and retry. A partial upload can remain in Sessions.

For a comparison, first try a few seconds with the strings muted, a repeated note picked lightly then firmly, a bend and a ringing chord. Play freely after that. A short repeat with the original effects can help isolate differences. Give each take a descriptive name. Keep the same guitar, pickup, channel and input gain for both.

## Implementation and verification

This is a separate Vite entry point. The recorder worklet copies only the selected channel to the existing capture buffer. It tries the track's reported sample rate first. The WAV and saved session use the actual audio context rate. The saved `kind: "input"` metadata includes the selected channel, peak and audio settings when reported. It excludes device and group IDs. The take name occupies the existing session guitar-name field. The default all-fourths setup is a starting point for offline work. The recorder does not modify or calibrate the live profile.

No MIDI detector runs during capture. Stored tracking is null and the event log is empty. This means the ordinary session review will show no played notes. For a separate offline analysis, read only the committed byte count of the private float32 file at the metadata sample rate, pass the PCM to `replay` in [review.ts](../scripts/review.ts) with a copy of the metadata and `tracking` set to `"poly"` or `"solo"`, and compare the results with the intended phrase. Keep recordings, identifying details and raw analysis out of Git.

Run `npm run record -- /tmp/guitar-site/record` for a standalone production build. The full build also creates the route. Use an isolated copy with a temporary session directory for browser testing. The route relies on the existing same-origin session API for saving. The [automated recorder tests](../tests/record-input.test.ts) exercise a full five minutes of generated audio, an interrupted channel, the final partial buffer, denied access before pairing, retry after a lost chunk response and byte equality of the local WAV and authenticated playback.

## Zo release on 2026-12-20

[All 108 checks passed](measurements/fe9b165c8450-1797762175438.json). In a local Chromium test, simulated USB channels carried 220 Hz and 330 Hz tones. A 63.091-second take on channel 2 measured 330.001 Hz at 48 kHz. We made no session API requests before pressing Save. Private playback from a temporary local server matched the local WAV byte for byte. The completed take contained 12,113,408 bytes of PCM in 12 chunks and no MIDI events. No physical NUX hardware was available in this test.

We published only the new directory. All eight recorder files served by Zo matched the locally tested files. The deployed MIDI page had the same SHA-256 digest before and after the release, `665e7e5e3e0f67f164cc43e97cd9e9304879359dc1fec975a86a3cf417a844ac`. Recovery tag `research/input-recorder` points to the tested recorder source.

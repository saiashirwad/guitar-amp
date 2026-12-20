# Reviewing guitar sessions

**Sessions** is opt-in and tied to a paired browser. When armed, every live input connection records until disconnected or switched off. This includes silence, calibration and anything picked up by the selected microphone. Verify the input before arming. Demo clips alone do not record. The dry signal is what the interface delivers, including any effects in the hardware.

Press **M** with dialogs closed or choose **REC → Mark misfire**. The marker reflects when you noticed the issue. Review the preceding few seconds. **Dry** in the take list plays the recording through a separate audio player with its own volume.

## Reviewing locally on the host

- `npm run review` prints one JSON summary per take. Each includes the guitar at the start, time in milliseconds, markers, recorded MIDI note counts and a fresh replay with the current tracker.
- `npm run review -- <id>` includes note timing, keys and velocity. Add an integer from 0 to 100 after the ID to audition a different faint-note threshold in the analysis. No recording or profile is modified. Compare note counts and flagged timestamps, then check for lost soft notes.
- For a short dry excerpt, use `ffmpeg -f f32le -ar RATE -ac 1 -ss START -i input.f32 -t 4 excerpt.wav` in the private take directory, substituting the sample rate from meta.json and the starting second. Keep audio and identifiable metadata out of commits and public lab files.

The review flags notes under 40 ms and brief octave jumps that return close to the previous pitch. These can also be intentional. Missed notes require listening or a known reference. Replay uses recorded tracking mode, transpose, touch settings and pitch mode. With MIDI off there are no tracker events. The on-screen keyboard can contribute live MIDI events that the dry signal cannot reproduce. Main-thread timing, dropped messages, tracker history at take boundaries and manual controls can cause differences. Compare passages before deciding to change a profile.

A synthetic browser test on Zo used 220 Hz followed by 330 Hz through a MediaStream. The 3.30 s recording and offline replay both produced MIDI 57 and 64. The transition occurred at 1512 and 1515 ms respectively. The first attack occurred at 102 versus 29 ms, illustrating why offline replay cannot measure live latency. A marker at 2949 ms survived upload and authenticated WAV playback reported the full duration. This test did not use a physical pickup.

## Storage and access

The Zo service runs `npm run serve` after `npm run build`. For local development use `SITE_ORIGIN=http://127.0.0.1:8765 npm run serve`. Set SESSION_DIR for both serving and review to override `~/.local/share/guitar-amp`. Keep it outside the repository and public web directory. Run one server per data directory.

The private pairing code grants full playback, recording and deletion access to all takes. Use `node server/index.ts pair` on the host to read it. The browser cookie lasts 30 days. To revoke all browsers, remove the pairing-code file and restart the service. Files are protected by host permissions and are readable by the host account. They are stored unencrypted on disk.

Recordings are split every ten minutes. Each sessions/UUID directory contains meta.json, mono float32 little-endian input.f32 and, after finalization, finish.json with MIDI messages [ms, status, data1, data2], settings changes and marker times. The worklet transfers 49,152 samples per block to the browser for ordered upload. Closing early or losing connectivity can leave a partial take with only committed audio and initial settings. Wait for saving to finish. Upload failures disarm recording.

At 48 kHz the data rate is 192 kB/s, about 11.5 MB per minute. The server stops accepting data at 10 GiB of audio and final logs or 1,000 takes. Delete old recordings from Sessions to reclaim space. No automatic eviction.

## Pitch-only tracking

New takes contain the dry input, MIDI events, settings changes and misfire markers. The selected bend range is saved with each settings snapshot. Review assumes ±2 semitones for older files without a recorded range. The live tracker no longer estimates positions or writes a tab log. Older recordings remain readable.

## Historical fret estimates from 4226ce4

An armed live MIDI take from this version also includes a compact `tab` array in finish.json. The single-take review prints it alongside the initial setup and time-stamped setup changes. Each row holds start and last observed times in ms, original MIDI key, physical string, capo-relative fret, status, velocity and optional pairs of time in ms and cents from the original key. Times are relative to capture. String zero and fret −1 indicate no available placement. Status 0 means a suggestion, 1 means confident, 2 means an inferred chord note that was never sent to MIDI. The pitch trace retains changes of at least three cents at intervals of at least 30 ms. The log is bounded to 16,000 notes and 65,000 curve points. A `tabTruncated` flag reports hitting a limit. Playback from the session list remains dry audio. Older recordings have no stored position log.

## Historical MIDI recordings from 97fb999

Recordings made with this version retain the same position row format. Each note starts at the accepted detector frame, before instrument transpose, with the velocity curve applied. A string fit can update the position of that active note. Only status 0 and 1 are produced. Older status 2 entries can still be reviewed. No amp tone is attached to new takes. Replay assumes standard tuning if no custom setup was stored.

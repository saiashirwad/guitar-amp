# Guitar test recordings

All eight excerpts come from Freesound HQ previews released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Each is a mono 44.1 kHz MP3. Excerpts have short fades and a fixed gain targeting −19 dBFS RMS with a peak limit on the applied gain. Chords with long decays stay quieter to preserve their attack. No pitch correction was applied.

| Clip | Source and artist | Excerpt in seconds | Recording |
|---|---|---|---|
| Blues lead | [BBKing.wav](https://freesound.org/people/alexnekita/sounds/333245/) by alexnekita | 0.25–7.85 | Clean amp, expressive high-register lick |
| Strat loop | [clean guitar loop.wav](https://freesound.org/people/mil_dew/sounds/613906/) by mil_dew | 0–13.52 | 71 BPM Stratocaster direct input |
| A major | [Clean A Chord](https://freesound.org/people/loudernoises/sounds/452847/) by loudernoises | 0–4.5 | Les Paul Junior direct input, P90 pickup |
| G chord | [Clean G Chord](https://freesound.org/people/loudernoises/sounds/452845/) by loudernoises | 0–4.5 | Same direct setup |
| String bend | [guitarbend.wav](https://freesound.org/people/guitarguy1985/sounds/52080/) by guitarguy1985 | 0–2.82 | Clean bend and release |
| Jazz lick | [Clean BQ](https://freesound.org/people/tripjazz/sounds/649365/) by tripjazz | 1.2–14.7 | Jazz phrase recorded in KORG Gadget |
| Low riff | [slip the e to g.wav](https://freesound.org/people/aceinet/sounds/417150/) by aceinet | 0.3–11.3 | Clean low-register blues riff |
| Driven solo | [Solo 0](https://freesound.org/people/afgbeveridge/sounds/580512/) by afgbeveridge | 0–12 | Distorted Schecter guitar in E, a deliberately harder tracking case |

## Listening checks

Compare A major with the open voicing A2, E3, A3, C♯4 and E4. In the G chord listen for the low G and ringing D and G octaves. Spectral peaks in String bend rise from about MIDI 73 near 0.25 s to 75.8 around 0.85 s before falling back to 73 near 1.16 s. These are listening and spectral reference points. The recordings do not include performer-annotated MIDI.

## Palm mutes

[Hegel Pedroza, Wallace Abreu, Ryan M. Corey and Iran R. Roman, *Guitar-TECHS* (ICASSP 2025)](https://zenodo.org/records/14963133), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Source file `P1_techniques/audio/directinput/directinput_PalmMute.wav` in `P1_techniques.zip`.

This 116 BPM riff is a new arrangement of the player's clean, palm-muted electric guitar samples. Individual plucks were trimmed, faded, level-matched, sequenced and layered into fifths and octaves, then exported to mono MP3. Low E chugs alternate with E5, G5, F5, B♭5 and A5 power chords over four bars. The dataset MIDI describes the original takes, not this arrangement.

## All fourths

[Hegel Pedroza, Wallace Abreu, Ryan M. Corey and Iran R. Roman, *Guitar-TECHS*](https://zenodo.org/records/14963133) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [generator](../scripts/transcription/fourths-demo.ts) trims P1 direct-input plucks, raises strings 2 and 1 by a semitone through resampling, applies gain and fades, then sequences and layers the notes. The solo and chord arrangements are new. Each is a 48 kHz mono MP3. The same open plucks supply the example's six stiffness estimates. The [controlled replay](fourths.md) uses a separate recording collection.

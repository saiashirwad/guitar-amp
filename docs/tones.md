# Tone references

These presets interpret a particular sound from each player. The listening targets below are design choices. These are independent interpretations without artist captures or endorsements.

## Eric Johnson

Johnson describes the midrange and gain of a late-’60s Marshall JMP with a Tube Driver as the basis for his violin-like lead sound in [MusicRadar’s interview](https://www.musicradar.com/news/guitars/eric-johnson-and-mike-stern-talk-joint-album-eclectic-615765). [Guitar World’s breakdown of “Cliffs of Dover”](https://www.guitarworld.com/gear/the-secrets-behind-eric-johnsons-guitar-tone-on-cliffs-of-dover) also identifies the EP-3 Echoplex and the rounded attack.

Aim for a pronounced singing midrange, smooth clipping, restrained treble and a dark repeat. Listen to a bent note held for two seconds. The initial pick should recede behind the sustained note, and the echo should stay audible in the gap after muting.

## Guthrie Govan

For his Aristocrats live rig, Govan describes using a [Victory V30 MkII](https://www.guitarplayer.com/players/there-are-some-bizarre-nebulous-forces-at-work-guthrie-govan-on-gigging) and a [volume pedal before the amp with modest delay and reverb](https://www.guitarworld.com/features/guthrie-govan-guitar-buying). His [earlier Cornford interview](https://www.tonejourney.com/post/guthrie-govan-interview-2007) emphasizes retaining playing detail under drive.

Keep lows tight going into saturation. Preserve pick attack, upper-mid clarity and enough gain for legato. Play the same phrase twice, turning down the dry input by 12 dB the second time. The quieter pass should sound cleaner. Check that fast notes stay distinct.

## Mateus Asato

[Neural DSP’s description of Asato’s signature rig](https://neuraldsp.com/news/introducing-archetype-mateus-asato) distinguishes a bright British clean sound on the verge of breakup from a warmer, high-headroom clean. Aim for the first sound with light compression and space around the notes. Pick a double-stop softly, then dig in. The harder attack should add a little grit while the two pitches stay clear.

## Tosin Abasi

[Abasi’s signature rig](https://neuraldsp.com/plugins/archetype-abasi) uses compression for punch when thumping. Aim for a crisp attack, controlled bass and very little echo. Alternate muted thumb strokes and fretted notes. The gaps should stay quiet and the next stroke should cut through. The thumb articulation comes from [Abasi’s playing technique](https://www.youtube.com/watch?v=Al-lotPmrRo).

## Allan Holdsworth

In [a 2004 Guitar Player interview](https://allanholdsworth.info/ahwiki/index.php/Patron_Saint_%28Guitar_Player_2004%29), Holdsworth describes wanting the sustain and weight of an overdriven amp with less audible distortion. Aim for smooth, full mids and a soft top end. Pick the first note of a legato run, hammer on the rest, then hold the last note. Listen for even note levels and a clear decay free of high-frequency fizz.

## Comparing changes

Use the same dry recording for each comparison. Match listening levels *after* processing. Compare the opening pick, the sustained vowel sound and the decay separately. Synthetic plucks help catch regressions, but pickup loading, picking technique and feedback from a loud speaker all affect the result on a real guitar.

## Metal rhythm

- **Hetfield Thrash.** [Mesa’s TriAxis history](https://legacy.mesaboogie.com/amplifiers/electric/tube-pre-amplifiers/triaxis-programmable-pre-amp/index.html) describes focused Mark series drive and scooped rhythm sounds. Here the low end is tightened before clipping and the mids are cut around 750 Hz afterwards. Listen for a crisp attack over a low, chunky palm mute.
- **Gojira Rhythm.** [Joe Duplantier’s signature amp collection](https://neuraldsp.com/plugins/archetype-gojira) emphasizes definition under heavy saturation. This voice lets more bass into the drive stages than Modern Djent. Check that low sustained chords keep their weight after the attack.
- **Modern Djent.** This is a genre preset. Try a short, low staccato riff. A fast onset, reduced low end before clipping and a downward expander should leave clear gaps. [Misha Mansoor’s rig manual](https://downloads.neuraldsp.com/file/archetype-misha-mansoor-x-installers/Archetype%20Misha%20Mansoor%20X%20v1.0.0.pdf#page=22) provides context for using a gate around high gain. A very quiet interface may need more input gain.

## Sustained leads

- **Petrucci Lead.** [Petrucci’s signature collection](https://neuraldsp.com/plugins/archetype-petrucci) highlights sustain, harmonics and delay. Aim for an even legato line with a focused high midrange and short gaps that remain intelligible.
- **Gilmour Lead.** [Gilmourish’s documentation of The Wall](https://www.gilmourish.com/?page_id=50) describes fuzz and delay in the lead sounds. This interpretation pairs broader bass and near-symmetric clipping with a soft attack and a 380 ms repeat. Try a slow bend into a held note. The echo time is a musical choice for this preset.

## DSP design and verification

The engine uses a cascade of filters and nonlinear stages, informed by [block-oriented amplifier modeling](https://www.dafx.de/paper-archive/2017/papers/DAFx17_paper_35.pdf). The filters, envelope-based supply sag and saturation curves were designed around the listening and measurement targets above. The model does not solve tube circuit equations.

Clipping produces harmonics that can fold back into the audible band. See [DAFx on nonlinear waveshaping and aliasing](https://dafx.de/paper-archive/2016/dafxpapers/20-DAFx-16_paper_41-PN.pdf). Here the signal is interpolated to four times the host rate, driven through two coupled stages, then filtered before decimation. A soft limiter protects the output after the room and echo. A regression probe checks three specific foldback frequencies with a 3.7 kHz input at 48 kHz. This narrow test cannot establish alias-free operation on every input.

The speaker filters approximate bass resonance, midrange dips, cone breakup and treble rolloff. [Celestion’s Vintage 30](https://celestion.com/product/vintage-30/) and [Heritage G12M](https://celestion.com/product/heritage-series-g12m/) give physical references for bandwidth and contrasting voicings. Three speaker profiles use original parametric responses, with a fourth based on a capture. Two allpass delays scatter short room reflections independently of the longer echo.

Run `npm test` for response, dynamics, decay and alias checks. Run `npm run render` to compare the dry guitar recording through every preset. The reference level is approximately −18.5 dBFS RMS with one second of tail. RMS matching helps comparisons but does not guarantee equal perceived loudness. A dry six-string arpeggio also cannot validate an extended-range metal part or a sustained lead bend.

## Measured V30 response

Hetfield Thrash, Gojira Rhythm, Modern Djent and Petrucci Lead use [Engl Celestion V30 SM57 center-01.wav](https://freesound.org/people/jesterdyne/sounds/116735/) by jesterdyne under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [preparation script](../scripts/ir/prepare.py) converts the capture to minimum phase, tapers the tail and lowers gain by 10 dB. Its magnitude differs from the original by a median 0.30 dB and a 90th percentile of 1.04 dB over 100 Hz–7 kHz after compensating the level change. This measures the isolated kernel on a linear frequency grid at 44.1 kHz. The complete presets additionally shape bass resonance, presence and high-frequency rolloff.

At 48 kHz the resampled kernel uses 384 taps. Direct convolution produces each sample immediately without waiting for another audio block. The short response retains more detail in the speaker's upper midrange than the parametric stack. Compare Heavy Rhythm with Gojira Rhythm using the same muted notes. The four captured voices share a cabinet but differ in preamp filtering, response to attacks and gain.

## Listening pass

The first lead renders were too alike on the blues clip. The Petrucci voice now uses the measured V30 response and two repeats at three quarters and one full delay interval. Gilmour has an extra oversampled fuzz stage and darker repeats with gentle pitch drift. Johnson uses the same moving echo with a narrower speaker response. The direct notes stay unmodulated. The lead presets use light expansion below −65 dBFS to reduce noise between phrases.

For the metal comparison, select Palm mutes. Hetfield emphasizes low chugs with scooped mids. Modern Djent has a lighter bottom and a pronounced attack. Gojira leaves a thicker lower midrange. All three use the same V30 recording. Compare the dry signal before judging whether the pickup needs input calibration. The guitar profile gain affects live processing while Dry remains unchanged.

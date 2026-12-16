# From the sound in your head to your hands

[Play the listening experiment](https://sustain-texoport.zocomputer.io/ear/) · [Source at 60f037e](https://github.com/saiashirwad/guitar-amp/tree/60f037e49c6e940d1e3b915f760a3c2709d2c168/scripts/ear)

## Start with one note

The [Blues lead](riffs.md) recording by alexnekita lands on a high D at about 3.36 seconds. It rings for nearly three seconds. Press **Home**, **Glow**, then **Ache**. Keep an ear on the guitar as the other instruments enter. The same D is the root of Dm9, the third of B♭maj9 or the major seventh of E♭maj9. The guitar recording stays untouched. The different notes your ear wants to hear next are the point of this experiment.

Try singing that next line before picking up the guitar. Use **Hum a phrase** for up to twelve seconds, or **Open audio** for a short voice memo. **Guitar** plays a fretted approximation. Each number replays a note in the selected sound. Try a different hand position, change octave, or slow down. Fret numbers run left to right in time, high E on top. The chord grips underneath read from low E to high E, with × for muted strings.

This separate page keeps the clip in browser memory. It never pairs, uploads, joins the amp session recorder or saves takes. Reloading loses the idea. Keep an original voice memo if you want it later.

## What the sketch establishes

The lab reuses the Solo listener offline at 48 kHz. It groups stable pitch estimates after a short median filter, rounds to frets, and chooses a route through standard tuning, up to fret 22. Movement, string skips and distance from the selected position all cost something. Only whole-line octave shifts are allowed. A plucked-string approximation feeds the existing Mateus Asato Clean preset. The ending uses synthesized bass and electric piano. It only considers the last pitch. The example is a CC0 recording. No private performances entered these tests.

- A five-note synthetic MediaStream went through the browser microphone path. It returned A3, B3, C4, E4 and D4 and the audio track ended on stop. A sung human take in a room remains untested.
- The original Blues lead and the synthetic guitar rendering both yielded A5, G♯5, G5, F5, G5, F5, D5, B4, D5. That agreement covers the main pitches. It misses the bend into the first A. Opening the String bend excerpt also produced several fret suggestions during a continuous bend.
- The tests check all twelve transpositions of each chord grip, different fret preferences, a quiet synthetic phrase with vibrato and a repeated note after a breath, silence, and the absence of accompaniment before the final note.
- This is a single-line tool. A noisy recording, free slides, octave errors and out-of-tune humming can change its reading. The same listener evaluates both input and playback, so a round trip cannot independently prove musical fidelity. The chord names describe the accompaniment. The labels describe an intention, not a universal emotional response.

Use `npm run ear` to build only this page, `node --test tests/ear.test.ts` with FFmpeg to repeat the checks, or `npm run checkpoint -- 60f037e` to rebuild and measure the project in isolation.

The **Find chords** link now opens [a separate harmony experiment](harmony.md) with the final pitch of the line. The comparison lets you search by ear before seeing the chord shapes.

## What would make the instrument worth returning to?

These are proposals for further experiments. The harmony lab tests the first idea with chords.

**Find a note you cannot sing.** Give the player two short endings with one audible difference. The player picks the one closer to the sound they imagined, or rejects both. First vary where the melody lands, then the bass, then the delay before the landing, then the bend into it. Let them go back one choice at any time. Reveal the fingering only when they want to play. Test with a melody the player knows well enough to recognize but struggles to sing. See if they can get closer in four choices than by hunting for it on one string.

**Play with someone who remembers.** Choose an unfinished phrase from a previous session. Cut it one breath before the ending. Play a new ending, then hear the original. Tomorrow, bring back just the rhythm of the answer on a cello beneath the new performance. Start with six hand-picked phrases and permission to use those alone. The first test is whether the player spontaneously answers twice.

**Change who leads.** Build an arrangement by singing one part at a time. Play the bass you imagined while the guitar takes yesterday's melody. Drop the bass and listen for the empty space. Have the other parts follow an intentional early entrance or long pause. The hard test is a partner that can wait through a false start and come back in when you play the same pickup twice.

**Turn a rehearsal into a piece.** When a player returns to a phrase on different days, keep the performances in their original voices. Try them as an opening, a distant reply, and a final return with one changed note. Let the player decide which repetitions mean something. A convincing result should still sound like the same person on three different nights.

**Let the guide disappear.** Tomorrow, play the phrase back once. Show only the first fret. Let the player find the rest and ask to hear one troublesome transition in isolation. After a week, try it in another position without the display. Being able to put the screen away is the strongest test of whether the tool taught anything.

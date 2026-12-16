# Find a chord by ear

[Play the experiment](https://sustain-texoport.zocomputer.io/harmony/) · [Source at 90e1a26](https://github.com/saiashirwad/guitar-amp/tree/90e1a265f5c81e7ce67b6ee6bb0f05926d4cdc72/scripts/harmony)

## The listening test

Imagine a chord. Sing whichever part of it you can follow. Is it the top line, or the bass? Select that part, then **Hum a note** for two seconds. The small button between − and + plays the note on its own. Those buttons also let you find it without a microphone.

Try **Play both** before looking at the guitar. **Closer to A** keeps A and replaces B with a related sound. **Closer to B** does the reverse. **Neither** changes both. **Back** restores the previous search. The keyboard shortcuts A and B play the individual choices. Escape stops playback.

Use **Add A** or **Add B** when a chord feels right. With **Lead-in** on, the last chord in your loop plays before each candidate. Listen to how the transition feels. Try humming the next bass note. Loop up to eight chords at two beats each, then use **Show chords** to see the names and standard-tuning grips. The diagrams read low E on the left through high E on the right. A circle means open, a cross means mute. The number beside a higher-position diagram is its first fret.

## A small discovery

The opening comparison on a fresh page keeps your little finger on fret 3 of the B string. Keep that D ringing through both chords. In Cadd9 (× 3 2 0 3 ×) it is the ninth. In B♭maj7 (× 1 3 2 3 ×) it is the major third. The bass drops a whole step while two inner voices rise by a semitone and a whole step. Try picking just those two inner strings. Then add the outside voices back. This is one way to practice hearing what actually moved.

## What the search knows

[The ear lab](ear.md) can open this page with the last detected note in a URL fragment. The standalone microphone path uses the same listener and chooses the longest stable segment of at least 240 ms. It rounds to a semitone and shifts by octaves when needed. Supported pitches are G3 through E5 for the top voice and E2 through G3 for the bass.

The search enumerates ascending root-position guitar voicings, allowing three to five ringing strings and up to four fretted notes. It can mute one string above the bass, omits the fifth in some extended grips, and limits the stretch between fretted notes. It keeps one economical shape per chord name for each anchor. The 20 chord types cover triads, suspended, extended and altered sounds. Inversions, alternate tunings, open-ended chord recognition and automatic transcription of sung chords are outside this experiment.

Suggestions compare shared pitch classes, outer-voice distance, chord quality and fingering cost. The current choice and its rejected alternative inform the next ranking. Recent names are deprioritized while there are fresh candidates. There is no learned taste model. A hum supplies one constraint and many answers remain possible.

Audio is a modeled stereo downstroke from the exact frets in the diagram. The input stays in the tab. Only the loop's chord selections and anchor settings persist in browser local storage. The page does not use the private session recorder.

## Checks and open questions

Run `npm run harmony` to build the standalone page. Run `node --test tests/harmony*.test.ts` to verify grip spellings, selection behavior, hum extraction and strums. At 90e1a26 the checks covered 1,329 anchor and chord combinations across 38 anchor settings. They also checked 22 ringing strings in five example grips using phase drift around the intended fundamentals.

On Zo, browser checks included the initial blind comparison, reveal, retaining a choice, going back, lead-in, loop timing, reload, and simulated microphone capture. A 330 Hz stream yielded E4. Cancel released the stream even when permission resolved late. These checks establish behavior with known signals. The fingerings still need trying by hand. No human humming accuracy or preferred sound was established.

For a useful next test, record a familiar progression privately and set it aside. Reconstruct it by ear using only the bass line and comparisons. Before revealing anything, compare the result with the recording and mark the first moment the feeling diverges. Repeat with the top line as the constraint. This can distinguish trouble finding pitches from trouble choosing the harmony between them.

# Repeated picking in Poly mode

On Zo, the [session baseline](https://github.com/saiashirwad/guitar-amp/commit/c915804362cfd718986946990e20b8f748a1d24f) correctly followed the pitch of a repeated note but merged five picks into the first. A second pick can be quieter than the ringing string. We tested whether the brief burst of treble at contact could identify another attack without restarting a sustained bend or chord.

[17346c1](https://github.com/saiashirwad/guitar-amp/commit/17346c1dca132f19f07c6a5ed8f78bdecb9a607d) compares second differences in overlapping 512-sample windows, using data already in the FFT buffer. It requires seven stable hops after the previous attack, about 75 ms at 48 kHz. It rejects a second strong voice and small bursts preceding a much larger one.

## What changed

- The 48 kHz six-pick phrase went from one detected attack to six. Median delay across those six was 33.83 ms. The old 31.33 ms figure describes only the first attack. The populations differ, so subtracting them would give a misleading latency estimate.
- Moving the phrase in 32-sample increments through one full hop gave **79 of 80** expected repeat attacks within 60 ms. One repeat was missed at a 384-sample offset. This tests alignment sensitivity on the same performance.
- No other fixture generated an explicit repick flag. This includes ten recordings, sustained bends, vibrato and chords. Real recordings lack complete labels, so this check cannot tell us how many real picks we missed or how many unrelated pitch jumps occurred.
- Every frame precision, recall and cents metric stayed identical. A major still has three of five attacks. The change only addresses repeated picking when one voice was already ringing. It cannot reliably assign an attack inside an established chord.

## Alternatives and next checks

A 4% treble threshold generated four suspicious retriggers across Blues lead, String bend and Jazz lick. Raising it to 6% removed those flags. Requiring exactly one candidate in the new frame missed two genuine attacks when brief sidebands appeared. The released rule admits a new companion below 80% of the dominant voice's velocity. These intermediate trials were exploratory and have no separate release tags.

Run `node --test tests/poly-attacks.test.ts` with FFmpeg to reproduce the alignment sweep and absence checks. Compare [the test](../tests/poly-attacks.test.ts) with [the tracker](../src/midi/tracker.ts). Next, check palm mutes and quiet repeated notes on a real guitar at 44.1 and 48 kHz. Use marked private takes and inspect the few seconds before each marker. Keep private audio outside this public archive.

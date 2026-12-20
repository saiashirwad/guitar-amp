# Recovering quiet chord tones on the live MIDI path

20 December 2026 · Zo, Node 26.15.1 · [prior detector f6b4d33](https://github.com/saiashirwad/guitar-amp/tree/f6b4d33788f78dd5a3abf57cc41e951b030c37a0/src/midi) · [revised detector d1831fd](https://github.com/saiashirwad/guitar-amp/commit/d1831fd16f552486f87297bd47e5334aa5c3fcff) · [new audit](../scripts/transcription/poly-audit.ts)

The audio-thread detector still emits a Solo update every 256 samples or a Poly update every 512 at 48 kHz. Neither waits for a worker. The numbers below describe detector output before the velocity gate, transposition, synthesis or device buffering. The separate transcription worker can revise its display independently.

## What changed

- During a Poly attack, the latest 7 ms of waveform is checked against lags around the dominant period and two longer multiples. A lower pitch needs stronger recurrence and measurable fundamental energy. This helps when an overtone takes the lead before the full spectrum resolves.
- Once several voices are present, [Focus](../src/midi/focus.ts) can admit quieter notes with separate partials and five frames of confirmation. A fifth and its harmonics can imitate an absent bass. [Tracker](../src/midi/tracker.ts) now checks the remaining spectrum for competing explanations.
- [Octave recovery](../src/midi/poly-evidence.ts) compares a bass fundamental with its second and fourth partials four hops earlier. Independent growth of both upper partials while the bass holds steady can restore a new octave in a chord. Allowing a 35% bass dip was too permissive, producing 11 extra pitches across 56 mixtures at 240 ms. Tightening the stability and growth requirements brought extras back to two.
- A low open pitch extends the Solo lag search, including half a semitone of detuning. A longer history buffer is allocated when two periods no longer fit. For tunings below 65 Hz, Poly can separate sustained bass peaks with a second FFT using twice the history, decimated by four. It uses the ordinary fast window at the attack. A short-window magnitude limit helps avoid stale bass after muting. The extra analysis may still affect fast low-string changes.

## Results

The [original study](transcription.md) describes the fixtures and label limitations. We re-ran both versions with the same 128-sample inputs. Counts of chord hits, missed pitches and extras use sets of integer MIDI pitches at the stated snapshot. A pitch set cannot identify which string was played. These fixtures informed development, so this is a regression comparison.

| Check | f6b4d33 | Revised |
|---|---:|---:|
| Isolated recordings with any wrong pitch in the first 240 ms | 30/480 | 6/480 |
| Isolated recordings with exact pitch set at 240 ms | 478/480 | 479/480 |
| EGFxSet mixtures at 80 ms, hits / misses / extras | 87 / 121 / 15 | 81 / 127 / 4 |
| EGFxSet mixtures at 240 ms, hits / misses / extras | 138 / 70 / 2 | 160 / 48 / 2 |
| EGFxSet mixtures with exact pitch set at 240 ms | 15/56 | 25/56 |
| Guitar-TECHS major triads with exact pitch set 500 ms into beat | 54/69 | 66/69 |
| Synthetic A major, attacks and frame recall | 3/5, 57.3% | 5/5, 94.5% |
| Synthetic bend over bass, attacks and frame recall | 2/3, 81.7% | 3/3, 85.6% |

The early chord comparison shows a tradeoff. Six more target pitches were missing at 80 ms while 11 fewer spurious ones sounded. Some sustained octaves remain indistinguishable from overtones. Real guitar clips with bends and leads lack full labels. The synthetic A major median attack delay across the five hits was 77.3 ms. The prior 73.3 ms covered just three hits.

## Range checks

The synthetic sweep uses E1, F♯1, A1, B1, C2, D2 and E2 at 44.1 and 48 kHz, on pitch and 25 cents flat. Each case spans six spectra and four onset alignments. The revised Listener gets the nominal open pitch as its floor. E1 is the lowest selectable pitch, used by the eight-string Drop E preset. This setup tests known low strings only.

| Exact single pitch within 50 cents | f6b4d33 | Revised |
|---|---:|---:|
| Solo first nonempty frame | 338/672 | 672/672 |
| Solo last frame by 160 ms | 336/672 | 672/672 |
| Poly first nonempty frame | 140/672 | 646/672 |
| Poly last frame by 160 ms | 324/672 | 672/672 |

Latest first report was 55.2 ms in Solo and 81.3 ms in Poly. These are synthetic sample offsets. Test a real extended-range instrument with close intervals, noise and changing pick strength before relying on the same results in a performance.

## Repeat

Run `node scripts/transcription/poly-audit.ts` for the range sweep and `node --test tests/poly-{attacks,evidence}.test.ts tests/solo.test.ts tests/tracker.test.ts` for the regressions. The attack tests require FFmpeg. For the recording checks, prepare the four [audio fixture folders](../scripts/transcription/README.md#real-audio-and-model) and pass the scratch path as the sole argument to the audit. No model download is needed. To compare the old detector, run a copy of the audit script in the same path of a checkout of f6b4d33 with Node type stripping. That revision ignores the fourth Listener argument. The historical `lower.mjs` ablation is specific to the old source.

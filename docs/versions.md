# Research history

Each commit link resolves to the full SHA. Tags below use the `research/` prefix. A measurement can be archived later than the code it describes. The first browser reports did not record a build SHA. Their version identifies a compatible harness, and the linked archive commits establish when the files entered Git. Compare buffer hints within a v2 run because v1 also used an earlier detector.

| Commit | Tag suffix | What changed and where to check it |
|---|---|---|
| [`b4b8fde`](https://github.com/saiashirwad/guitar-amp/commit/b4b8fde99b801557674c75752f47e4d086bd5056) | — | Initial README and icon. No playable build. |
| [`e8523f6`](https://github.com/saiashirwad/guitar-amp/commit/e8523f6c9ad7d7a189862a05233c8c89b6ceb817) | first-rig | First playable amp, instruments, tracking, lab and [Solo notes](tracking.md). |
| [`af73160`](https://github.com/saiashirwad/guitar-amp/commit/af731600e2939b31d0e3014a92205d283ff027e3) | v30 | [Measured speaker response](../scripts/ir/README.md) for heavy sounds. |
| [`1349d7c`](https://github.com/saiashirwad/guitar-amp/commit/1349d7ce740b9b0556da9f6779475e71dc734a46) | benchmark-v1 | First [Zo browser report](benchmarks/zo-swiftshader.json), interactive buffer only. |
| [`9c2329a`](https://github.com/saiashirwad/guitar-amp/commit/9c2329a0509039979827681694c3e7b9ced5dd3e) | simd | SIMD in Solo, minimum buffer and benchmark v2. [Mac](benchmarks/apple-buffers.json) and [Zo](benchmarks/zo-buffers.json) comparisons. Also archives the [interrupted Mac v1 run](benchmarks/apple-metal-3.json). |
| [`ce4694d`](https://github.com/saiashirwad/guitar-amp/commit/ce4694dac96c7bb275f5aadad37ccf1c236893dd) | lead-baseline | [Lead voicings](tones.md), [palm mutes](riffs.md) and reference sound for the next three entries. |
| [`f9fad4b`](https://github.com/saiashirwad/guitar-amp/commit/f9fad4bc3349466f23818fdce97ef18aaa1d054b) | — | Archives the [tracking](measurements/tracking-ce4694d.json) and [loudness](measurements/amp-levels-ce4694d.txt) results for ce4694d. |
| [`42d9fd6`](https://github.com/saiashirwad/guitar-amp/commit/42d9fd6f80325141ebb1c5ef5d8af6c4a665f9a9) | — | Archives the [Home benchmark](benchmarks/home-buffers.json). Last commit before the session backend. |
| [`c915804`](https://github.com/saiashirwad/guitar-amp/commit/c915804362cfd718986946990e20b8f748a1d24f) | sessions | [Session capture, replay and calibration](sessions.md). [Isolated rebuild](measurements/c915804362cf-1797410931650.json) passed 46 tests. Every saved lab metric and all 14 amp level lines matched ce4694d exactly. |
| [`6afd22e`](https://github.com/saiashirwad/guitar-amp/commit/6afd22ecea2594dc4688d63a830050a14755b5df) | — | First build with source revisions in browser reports and private take metadata. Adds the isolated checkpoint command. |
| [`e38b4e6`](https://github.com/saiashirwad/guitar-amp/commit/e38b4e639ec4e905b31ae2aac13646b708d2207a) | — | Archives the c915804 rebuild and indexes the earlier experiments. |
| [`17346c1`](https://github.com/saiashirwad/guitar-amp/commit/17346c1dca132f19f07c6a5ed8f78bdecb9a607d) | poly-picks | [Six of six repeated picks](poly-picks.md) in Poly. [Zo rebuild](measurements/17346c1dca13-1797411043477.json) passed 47 tests. Amp levels unchanged. |
| [`d429f3d`](https://github.com/saiashirwad/guitar-amp/commit/d429f3da5d304442b381c26cb2afe97e890b1110) | — | Archives Poly findings and the timing sweep. Last revision before the ear experiment. |
| [`60f037e`](https://github.com/saiashirwad/guitar-amp/commit/60f037e49c6e940d1e3b915f760a3c2709d2c168) | ear | [Hum to guitar and change the ending](ear.md). [Zo rebuild](measurements/60f037e49c6e-1797413338063.json) passed 51 tests and matched every earlier tracking metric and amp level from 17346c1. |
| [`4b4b81f`](https://github.com/saiashirwad/guitar-amp/commit/4b4b81f810d47003c26f2c0a253404ecdd33ae5e) | — | Archives the first ear experiment. |
| [`90e1a26`](https://github.com/saiashirwad/guitar-amp/commit/90e1a265f5c81e7ce67b6ee6bb0f05926d4cdc72) | harmony | [Choose guitar harmonies by ear](harmony.md) with a sung top or bass note. [Zo rebuild](measurements/90e1a265f5c8-1797414814534.json) passed 58 tests and preserved the tracking and amp measurements from 60f037e. |
| [`633d4dd`](https://github.com/saiashirwad/guitar-amp/commit/633d4dde6beb871b715b40de61dc3a0c9e0773c3) | — | Harmony exercise notes. MIDI detector baseline for the transcription study. |
| [`2b59f8d`](https://github.com/saiashirwad/guitar-amp/commit/2b59f8d316d09915ed6dba17f32c165ec46a4513) | — | [MIDI position and chord study](transcription.md), [scripts](../scripts/transcription/README.md) and [Zo results](measurements/positions-633d4dd.json). Research only. |
| [`f6b4d33`](https://github.com/saiashirwad/guitar-amp/commit/f6b4d33788f78dd5a3abf57cc41e951b030c37a0) | transcription | [Research findings](transcription.md) and [baseline Poly audit](measurements/poly-f6b4d33.json) before the live changes. |
| [`4ea41af`](https://github.com/saiashirwad/guitar-amp/commit/4ea41aff1751cd320993504faaf5738394f376d0) | — | [String model](../src/midi/stretch.ts), custom tunings, extended range and capo. |
| [`48cadc7`](https://github.com/saiashirwad/guitar-amp/commit/48cadc73e49c5d3552d158790d0d189364fd81b0) | — | [TypeGPU benchmark](typegpu.md) with full spectrum, fit and readback. |
| [`d1831fd`](https://github.com/saiashirwad/guitar-amp/commit/d1831fd16f552486f87297bd47e5334aa5c3fcff) | — | [Low tunings and Poly](poly-recovery.md) with harmonic rejection, quiet chord tones and octave recovery. |
| [`1584acc`](https://github.com/saiashirwad/guitar-amp/commit/1584acc298091e1cc102b339db488535a3e10444) | — | [Transcription worker](../src/midi/transcription.ts), guided calibration, string assignment and a [trained chord classifier](../scripts/transcription/train_chord.py). |
| [`4226ce4`](https://github.com/saiashirwad/guitar-amp/commit/4226ce4e4f55057458bcafd49ead4446eaca67f9) | live-frets | [Live frets, tab and string lessons](live-frets.md), [recorded pitch curves](sessions.md#fret-estimates-since-4226ce4), [75 checks](measurements/4226ce4e4f55-1797743871373.json) and [Zo browser results](benchmarks/zo-frets-typegpu.json). |
| [`086e15e`](https://github.com/saiashirwad/guitar-amp/commit/086e15e6d71780c67e37c82b30a54ea5d041846f) | — | Archived the [live frets study](live-frets.md) and TypeGPU evidence. |
| [`f023a96`](https://github.com/saiashirwad/guitar-amp/commit/f023a96540f0014798b207513155b99d379017f2) | — | Reject fresh attacks beyond the tuning, suppress weak tails and gap retriggers, calibrate across the full pluck. |
| [`ab09da7`](https://github.com/saiashirwad/guitar-amp/commit/ab09da7baf0a1c01a75673c1014ad077e7a326c6) | — | MIDI-only UI, immediate live placement and [performance probes](../scripts/transcription/README.md#whole-performances). [First isolated build](measurements/ab09da7baf0a-1797745972538.json). |
| [`97fb999`](https://github.com/saiashirwad/guitar-amp/commit/97fb999f22677dd4c470657898d1ff06a842ac06) | midi-live | [Zo MIDI release](midi-live.md). Silent calibration blocks, replay and benchmark parity. [86 checks](measurements/97fb999f2267-1797746174071.json) and [separate songs](measurements/guitarset-check-97fb999.json). |
| [`abbb3a2`](https://github.com/saiashirwad/guitar-amp/commit/abbb3a2d1a663f4d43f54fd688429625ce6b07ea) | — | [Prior measurements and the 24-performance protocol](midi-live.md). |
| [`bf959cf`](https://github.com/saiashirwad/guitar-amp/commit/bf959cf27be89a38a6d6b4a335fcd8dacd85d68a) | — | All-fourths profile, open-string tuner and [initial replay](measurements/fourths-bf959cf.json). |
| [`38a66b6`](https://github.com/saiashirwad/guitar-amp/commit/38a66b6bd6f95525ca8852f7d2e330ec997b1b51) | — | Repeated notes, high bends and bright pickup harmonics. |
| [`1c3c379`](https://github.com/saiashirwad/guitar-amp/commit/1c3c37935e810af0d8199988faf37cef7e7fc68c) | — | [Two calibrated demo clips](riffs.md#all-fourths) and [intermediate replay](measurements/fourths-1c3c379.json). |
| [`d3e933c`](https://github.com/saiashirwad/guitar-amp/commit/d3e933cceb545effbd3b4a85cbb0325aa7987242) | — | Mute handling, bend limit and compact calibration controls. [98 checks](measurements/d3e933cceb54-1797747211747.json). |
| [`bc5e724`](https://github.com/saiashirwad/guitar-amp/commit/bc5e7245e1673287726869891e740e78f18afc41) | fourths | [Zo release](fourths.md) with chord fit correction. [99 checks](measurements/bc5e7245e167-1797747285716.json) and [live replay](measurements/fourths-bc5e724.json). |
| [`49d385a`](https://github.com/saiashirwad/guitar-amp/commit/49d385ae0c84b5fec13af6d33404f105bcfd3635) | — | Stabilize ambiguous markers and add full demo and dense strum probes. [Before traces](measurements/dense-bc5e724.json). |
| [`c797eb3`](https://github.com/saiashirwad/guitar-amp/commit/c797eb3f04b361fc51cb4765b8bc3807531747ab) | — | Per-voice harmonic verifier and decay protection. [102 checks](measurements/c797eb3f04b3-1797756367320.json). |
| [`dd2f769`](https://github.com/saiashirwad/guitar-amp/commit/dd2f769efcbdeee3756aa0aa0cdc7b5a4bf02e67) | dense-chords | [Zo release](dense-chords.md) with slot recovery, [103 checks](measurements/dd2f769efcbd-1797756667700.json) and [replay traces](measurements/dense-dd2f769.json). |
| [`2d20c83`](https://github.com/saiashirwad/guitar-amp/commit/2d20c83c5294132d5bfae53bd49bc1be8e46b88b) | — | Retire the live fretboard, positioning worker, calibration lesson and [position logging](sessions.md#pitch-only-tracking). |
| [`3e5fd4a`](https://github.com/saiashirwad/guitar-amp/commit/3e5fd4afb3e4b5d67318361c116391284a25bb00) | — | Independent MIDI bends, longer slides and selectable receiver range. |
| [`bc32397`](https://github.com/saiashirwad/guitar-amp/commit/bc32397d0a700079ae026fc575a0c8e17fc08c75) | poly-expression | [Poly expression and harmonic rejection](poly-expression.md), [106 checks](measurements/bc32397d0a70-1797757884085.json) and [measurements](measurements/poly-expression-bc32397.json). |
| [`fe9b165`](https://github.com/saiashirwad/guitar-amp/commit/fe9b165c845017cb77689a98c88b79dde3f712f5) | input-recorder | Separate [input recorder](input-recorder.md) with local WAV and opt-in private saving. [108 checks](measurements/fe9b165c8450-1797762175438.json). Live MIDI build unchanged. |

## Recover a version

Use a separate directory to keep the live Zo process and any work in progress intact. This example restores the first session-capable version. Replace the tag with any commit from the table.

```sh
git clone https://github.com/saiashirwad/guitar-amp.git guitar-review
cd guitar-review
git switch --detach research/sessions
npm ci
npm test
npm run build
```

For the frontend alone, run `npm run dev`. To try the backend in that copy, use `PORT=18767 SITE_ORIGIN=http://127.0.0.1:18767 SESSION_DIR="$(mktemp -d)" node server/index.ts` with an unused port. Earlier versions have no session server. Never point an older build at the live recording directory. Git restores source and tracked fixtures. It does not restore private takes, browser profiles, external services or audio hardware.

## Record the next experiment

1. Commit the code and regression tests. From a checkout with the checkpoint tool, run `npm run checkpoint -- <trusted-commit-or-tag>`. An omitted target means HEAD. Uncommitted changes are excluded. Use Node 26, npm, tar and FFmpeg.
2. The command extracts that commit to temporary storage, installs locked dependencies, builds, runs every test, analyzes the lab and renders all tones. It writes a fresh JSON file in [measurements](measurements/) only after success. It records the full commit, tree, lockfile hash, tools, test counts and results. It leaves the deployed app untouched. Only run trusted code since the build runs under the current account.
3. Compare the same fixtures, scorer and sample rate. Document the hypothesis, alternatives tried, changes in both directions and remaining uncertainty. Link both result files and the tested SHA here in a follow-up commit. Keep old reports intact.
4. Save browser exports separately under [benchmarks](benchmarks/). Preserve warnings. A revision ending in `-dirty` indicates local changes. Repeat on a clean build before treating it as a release baseline. Keep personal recordings, raw session logs, credentials and device labels out of public commits.
5. Push the code and evidence to main. For a useful recovery point, create an annotated tag on the tested code SHA and push that individual tag. Never move an existing research tag.

# MIDI transcription probes

[Question, results and limits](../../docs/transcription.md) · [Detector at measurement time](https://github.com/saiashirwad/guitar-amp/tree/633d4dde6beb871b715b40de61dc3a0c9e0773c3/src/midi)

These scripts run outside the shipped app. They never open a guitar or read a saved session. Run commands from the repository root with Node 26.15.1 and FFmpeg. The real-audio study also used Linux x86-64, Python 3.12.1, curl and ONNX Runtime Web 1.21.0. All downloads and intermediates belong in a private scratch directory. Review upstream licenses before reuse. The app includes our trained chord model. The probe data, third-party weights and external model code stay outside the repository.

## Bends, vibrato and slides

Use `research/poly-expression`. These self-contained tests run the same Listener and MIDI note encoder used for live input.

```sh
node scripts/transcription/expression-check.ts bend-pedal bend-octave slide-overtone
node scripts/transcription/expression-check.ts --sweep > /tmp/expression-sweep.json
node scripts/transcription/expression-check.ts --challenge > /tmp/expression-challenge.json
node --test tests/poly-expression.test.ts tests/notes.test.ts
```

[Scoring and results](../../docs/poly-expression.md) · [Per-phrase output](../../docs/measurements/poly-expression-bc32397.json)

For the prior baseline, copy the same expression-check.ts into the same path in a separate checkout of `research/dense-chords` and run the Node commands there. That version uses a fixed ±2 semitone range and ignores the fourth argument to Notes.update. The new synthetic test uses ±12. For the recorded guitar comparison, the historical score-performances.ts and dense-check.ts probes use ±2. To repeat the ±12 run, pass 12 as the fourth argument to the MIDI update in each probe in a scratch checkout. Use the same audio and labels in both runs. The offline position metrics remain available for historical comparisons. Only the MIDI and pitch results inform the current app.

## Detector floor

For the original experiment, check out `research/transcription` in a separate directory. The standard test is self-contained after `npm ci`. The second command changes only the frequency floors loaded by this Node process. A source mismatch aborts the probe. Also accepts 59 Hz.

```sh
node scripts/transcription/probe.ts > /tmp/tuning-base.json
MIN_HZ=53 node --import ./scripts/transcription/lower.mjs scripts/transcription/probe.ts > /tmp/tuning-53.json
```

Compare [baseline](../../docs/measurements/tuning-633d4dd.json) and [53 Hz](../../docs/measurements/tuning-633d4dd-53hz.json). The revision field records the checkout used to execute the probe. Each isolated run covers six spectra and four start offsets. The strum test checks the reconstructed Focus path against the normal Listener. It counts a grid-aligned onset only once.

## Real audio and model

Use a new shell. Allow roughly 1 GB of space plus Python and Node dependencies. These steps use the [EGFxSet](https://egfxset.github.io/) Clean archive and [Guitar-TECHS](https://zenodo.org/records/14963133) single-note and major-triad files. The triad script reads just four ZIP members with HTTP range requests. If serving ranges is disabled, extract `midi_Set1_maj.mid` and `directinput_Set1_maj.wav` from each player's chords archive into `triads/` under the names `P1.mid`, `P1.wav`, `P2.mid`, `P2.wav`.

```sh
set -eu
code="$PWD/scripts/transcription"
scratch="$(mktemp -d)"
echo "$scratch"
cd "$scratch"
mkdir techs chords triads
python3.12 -m venv env
py="$scratch/env/bin/python"
"$py" -m pip install numpy==2.5.5 soundfile==0.14.0 mido==1.3.3
curl -fLsS --retry 2 'https://zenodo.org/records/7044411/files/Clean.zip?download=1' -o Clean.zip
for player in P1 P2; do
  file="${player}_singlenotes.zip"
  curl -fLsS --retry 2 "https://zenodo.org/records/14963133/files/$file?download=1" -o "techs/$file"
done
"$py" "$code/prepare.py"
(cd techs && "$py" "$code/techs.py")
(cd chords && "$py" "$code/chords.py")
(cd triads && "$py" "$code/triads.py")
for folder in . techs chords triads; do
  (cd "$folder" && node "$code/listen.ts" > listener.jsonl)
done
for folder in . techs; do
  (cd "$folder" && "$py" "$code/stretch.py" > stretch.jsonl)
done
```

For the shadow comparison use the public [browser demo](https://blog.mgechev.com/2026/12/18/sota-realtime-guitar-tablature/) assets. The probe verifies pinned SHA-256 values before importing either upstream JavaScript file or loading weights. If the public assets change, examine the new code and treat the run as a new model version. Use a disposable environment without secrets for external code.

```sh
printf '%s\n' '{"private":true,"type":"module"}' > package.json
npm install --ignore-scripts --save-exact onnxruntime-web@1.21.0
url=https://blog.mgechev.com/assets/guitar-ml
for file in beam_decoder.js onnx_engine.js basic_pitch.onnx guitar_v9_int8.onnx; do
  curl -fLsS --retry 2 "$url/$file" -o "$file"
  ln -s "../$file" "chords/$file"
  ln -s "../$file" "triads/$file"
done
for folder in . chords triads; do
  (cd "$folder" && node "$code/shadow.mjs" > shadow.jsonl)
done
"$py" "$code/score.py" > results.json
```

Compare with [recorded aggregates](../../docs/measurements/positions-633d4dd.json). Latencies vary by host. Each model call gets two seconds ending at the checkpoint, padded on the left, with no previous decoder state. Every pitch-set match requires the complete set of integer pitches, octave included, with no extras. Unisons count once in a set and twice in the string comparison. The exact tab check includes unused strings. In the isolated-note rows, `exactFirst` counts the first non-empty detector report and `firstExactMs` is conditional on the detector ever reaching the target by 240 ms. `kept` counts positions passing the exploratory confidence rule. The score script checks the expected populations before writing the report.

## Live implementation at 4226ce4

Prepare the EGFxSet and Guitar-TECHS folders above through the four Python preparation commands. The live studies have no v9 dependency. Keep the working directory at the scratch root. The classifier weights are already included for inference.

```sh
node "$code/evaluate-position.ts" . > position.json
node "$code/poly-audit.ts" . > poly.json
node "$code/evaluate-chords.ts" > chords.json
node "$code/check-chord.ts" > classifier.jsonl
```

The current detector sets the frequency floor from the guitar setup. For a repeat of the training experiment use the same scratch folder with the original `techs/manifest.json` order. This generates a local candidate file without touching the source tree.

```sh
"$py" -m pip install scikit-learn==1.10.0 scipy==1.18.1
OPENBLAS_NUM_THREADS=1 "$py" "$code/train_chord.py"
cmp chord-model.json "$code/../../src/midi/chord-model.json"
```

Floating point libraries can yield different trained parameters. Use a separate checkout to evaluate new weights before replacing the shipped model. See [method, credits and limitations](../../docs/live-frets.md).

## Whole performances

Use Node 26, Python 3.11+, curl and FFmpeg at the repository root. The [preparation script](performances.py) verifies the two archive checksums, reads the pickup mix, resamples to mono 48 kHz float32 and reads the per-string note labels. Data and traces stay under the ignored `.check/performances` directory. The recordings are [GuitarSet 1.1.0](https://zenodo.org/records/3371780) by Q. Xi, R. Bittner, J. Pauwels, X. Ye and J. P. Bello under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

```sh
python3 scripts/transcription/performances.py
node scripts/transcription/score-performances.ts --events > .check/performances/development-results.json
python3 scripts/transcription/performances.py --validation
node scripts/transcription/score-performances.ts --validation --events > .check/performances/check-results.json
```

With `--events`, each recording gets a JSON event list and time-aligned text columns for the reference and the live estimate, high E first. Use the text for concurrent positions. Each JSON voice retains its last assigned position, which may have changed after the initial attack. The app shows only the current frame. The first six pairs guided development. The second six pairs are other songs by the same players.

For the four folders prepared above, run `node scripts/transcription/live-chords.ts "$scratch"` and `node scripts/transcription/evaluate-position.ts "$scratch"` from the repository root. These use live fingering. The previous `evaluate-chords.ts` measures the research classifier. See [scoring and limitations](../../docs/midi-live.md).

## All fourths

Use the scratch folder and downloads above. For the detector replay only the EGFxSet Clean download and `prepare.py` are required. The demo generator uses the separate Guitar-TECHS P1 archive. Run from the project root on `research/fourths`. The last command rewrites both public MP3s and their six calibration values. It decodes the rendered files and exits unsuccessfully if the heard pitches differ from the arrangement at 200 ms into any beat.

```sh
node scripts/transcription/fourths-check.ts "$scratch" --details > "$scratch/fourths.json" 2> "$scratch/fourths.jsonl"
unzip -p "$scratch/techs/P1_singlenotes.zip" 'P1_singlenotes/audio/directinput/directinput_allsinglenotes.wav' > "$scratch/P1.wav"
node scripts/transcription/fourths-demo.ts "$scratch/P1.wav"
```

[Protocol, limitations, and release results](../../docs/fourths.md). Re-run the first command on `bf959cf` for the pre-detector baseline.

## Dense chords and transient notes

At `research/dense-chords`, use the prepared EGFxSet Clean and Guitar-TECHS folders above. The first two commands only require the bundled MP3s and FFmpeg. Run the timer on an idle machine. It measures the detector inside Node, excluding the browser and hardware.

```sh
node scripts/transcription/demo-audit.ts
node scripts/transcription/poly-cost.ts
node scripts/transcription/dense-check.ts "$scratch" > "$scratch/dense.json"
node scripts/transcription/poly-audit.ts "$scratch" > "$scratch/audit.json"
node scripts/transcription/live-chords.ts "$scratch" > "$scratch/chords.json"
```

For the previous detector, extract `bc5e724` in a separate directory and copy the files `demo-audit.ts`, `dense-check.ts`, `fourths-takes.ts`, `fourths-phrases.ts` and `poly-cost.ts` into its `scripts/transcription` directory. Run from that directory's project root. See [measurements and scoring](../../docs/dense-chords.md).

### Training the live voice verifier

Use a scratch environment with Python 3.12.1, NumPy 2.5.5, SciPy 1.18.1 and scikit-learn 1.10.0. The input folder needs both `techs/manifest.json` (Guitar-TECHS P1 and P2) for fitting and `manifest.json` (EGFxSet) for evaluation. Both must reference the prepared float recordings. Use absolute paths.

```sh
code="$PWD/scripts/transcription"
python3 -m venv "$scratch/voice-venv"
"$scratch/voice-venv/bin/python" -m pip install numpy==2.5.5 scipy==1.18.1 scikit-learn==1.10.0
(cd "$scratch" && OPENBLAS_NUM_THREADS=1 ./voice-venv/bin/python "$code/train_voices.py")
cmp "$scratch/voice-model.json" src/midi/voice-model.json
```

The seeded run reached its 42-iteration budget and emitted a convergence warning. We reproduced identical weights twice on Zo. Numeric libraries, file order or hardware can change the result. The command leaves the live weights untouched. Retest the full detector in isolation before using different weights.

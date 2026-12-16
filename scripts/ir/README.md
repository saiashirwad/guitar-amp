# Cabinet impulse response

[Engl Celestion V30 SM57 center-01.wav](https://freesound.org/people/jesterdyne/sounds/116735/) by [jesterdyne](https://freesound.org/people/jesterdyne/), licensed under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).

Retrieved from [Axion’s FLAC mirror](https://axion.cab/irs/cabs/engl-v30-sm57.flac) with [source manifest](https://axion.cab/irs/MANIFEST.json). Converted losslessly from FLAC to mono 24-bit PCM WAV at 44.1 kHz. The WAV retains all 13,781 samples. Peak amplitude occurs at sample 143.

The filename identifies the V30 and Shure SM57 center position. The creator’s description names a Hughes & Kettner cabinet while the filename says Engl. The exact cabinet model is uncertain. Preserve attribution, link the license and identify any further processing in distributed versions.

Run `python scripts/ir/prepare.py` with NumPy and SciPy to regenerate the embedded TypeScript kernel. The script uses real cepstral minimum-phase reconstruction, truncation to 344 samples with a 100-sample cosine-squared fade and −10 dB gain. The app resamples this kernel for the audio device. Only the generated kernel ships in the bundle.

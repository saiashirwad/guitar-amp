"""Fit stretched partials on isolated notes. Initial pitches come from Solo."""

import json
from pathlib import Path

import numpy as np


def stiffness(samples, midi):
    """Search tuning and string stiffness jointly with a soft harmonic comb."""
    fft_size = 32768
    spectrum = abs(np.fft.rfft(samples * np.hanning(len(samples)), n=fft_size))
    # Compress dynamic range so a loud fundamental cannot dominate partials.
    power = np.log1p(1000 * spectrum / (spectrum.max() + 1e-12))
    fundamental = 440 * 2 ** ((midi - 69) / 12)
    harmonic = np.arange(1, min(21, int(11000 / fundamental) + 1))
    stretch = np.geomspace(1e-6, 0.003, 96)
    # Use the first partial as the pitch reference even on a stiff string.
    grid = harmonic * np.sqrt(
        (1 + stretch[:, None] * harmonic**2) / (1 + stretch[:, None])
    )
    offsets = 2 ** (np.arange(-50, 51) / 1200)
    bins = fundamental * fft_size / 48000 * grid[:, None, :] * offsets[None, :, None]
    score = np.interp(bins, np.arange(len(power)), power).mean(axis=2)
    return float(stretch[np.argmax(score.max(axis=1))])


def main():
    manifest = json.loads(Path("manifest.json").read_text())
    listener = [
        json.loads(line) for line in Path("listener.jsonl").read_text().splitlines()
    ]
    solo = {(x["path"], x["ms"]): x["pitches"] for x in listener if x["mode"] == "solo"}
    for item in manifest:
        audio = np.fromfile(item["path"], dtype="<f4")
        for ms in [40, 80, 160, 240]:
            pitches = solo[item["path"], ms]
            fit = None
            if len(pitches) == 1:
                window = audio[item["onset"] : item["onset"] + 48 * ms]
                fit = stiffness(window, pitches[0])
            print(json.dumps(dict(**item, ms=ms, pitches=pitches, B=fit)))


if __name__ == "__main__":
    main()

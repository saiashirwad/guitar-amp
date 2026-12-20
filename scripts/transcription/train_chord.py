"""Fit a shared per-pitch classifier on generated tones and Guitar-TECHS P1 and P2 DI.
Run inside the prepared data folder (see README). No app or user audio is read.
"""

import json
from pathlib import Path

import numpy as np
from sklearn.neural_network import MLPClassifier

rng = np.random.default_rng(1457)
rate, size, frame = 48000, 16384, 6144
keys = np.arange(28, 94)
fund = 440 * 2 ** ((keys - 69) / 12)
ratios = np.array(
    [1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 3 / 2, 5 / 2, 7 / 2, 1, 2, 3, 4, 5, 6, 7, 8]
)
# Include neighbors of the first three partials to resolve semitone collisions.
ratios = np.r_[
    ratios, (np.array([1, 2, 3])[:, None] * 2 ** (np.array([-1, 1]) / 12)).ravel()
]
freq = fund[:, None] * ratios
near = np.rint(
    freq[:, :, None] * 2 ** (np.array([-26, -13, 0, 13, 26]) / 1200) * size / rate
).astype(int)
window = np.hanning(frame)


def features(audio):
    spectrum = abs(np.fft.rfft(audio * window, n=size, axis=-1))
    norm = spectrum / np.maximum(1e-8, spectrum.max(axis=-1, keepdims=True))
    data = np.log1p(norm[:, near].max(-1) * 100) / np.log(101)
    return np.concatenate(
        [data, np.broadcast_to((keys[None, :, None] - 60) / 36, (*data.shape[:2], 1))],
        axis=-1,
    )


def training_bank():
    sources = []
    for item in json.loads(Path("techs/manifest.json").read_text()):
        a = np.fromfile(Path("techs") / item["path"], dtype="<f4")[item["onset"] :]
        sources.append((item["midi"], a / np.std(a)))
    times = np.arange(11520) / rate
    for key in np.tile(keys, 7):
        f = 440 * 2 ** ((key - 69 + rng.normal(0, 0.115)) / 12)
        h = np.arange(1, 22)
        amp = (
            np.sin(h * rng.uniform(0.2, 1.1))
            * np.sin(h * rng.uniform(0.35, 1.4))
            / h ** rng.uniform(0.65, 1.7)
        )
        amp *= rng.uniform(0.4, 1.5, len(h))
        b = 10 ** rng.uniform(-5, -3.3)
        freq = f * h * np.sqrt((1 + b * h * h) / (1 + b))
        a = (
            amp[:, None]
            * np.sin(
                (2 * np.pi * freq)[:, None] * times + rng.uniform(0, 6.28, (len(h), 1))
            )
        ).sum(0)
        sources.append((int(key), a / np.std(a)))
    return sources


def batch(bank):
    audio = np.zeros((100, frame))
    y = np.zeros((len(audio), len(keys)), dtype=bool)
    for i, row in enumerate(audio):
        # Most real chords occupy a small span across adjacent strings.
        # Keep free mixtures too, so we also see alternate tunings and stretches.
        count = rng.choice([1, 1, 1, 2, 2, 3, 3, 4, 5, 6])
        grip = rng.random() < 0.58
        first = rng.integers(0, 7 - count)
        base = rng.integers(0, 16) if rng.random() < 0.7 else 0
        player = rng.integers(2)
        for j in range(count):
            if grip:
                fret = 0 if rng.random() < 0.21 else base + rng.integers(5)
                n = 120 * player + 20 * (first + j) + fret
            else:
                n = (
                    rng.integers(240)
                    if rng.random() < 0.7
                    else rng.integers(240, len(bank))
                )
            key, source = bank[n]
            start = rng.integers(len(source) - frame)
            row += rng.uniform(0.14, 1) * source[start : start + frame]
            y[i, key - keys[0]] = True
        row += rng.normal(0, rng.uniform(0, 0.003), frame)
    x = features(audio)
    # Include hard negatives around strong partials and a random sample of quiet bins.
    keep = y | (x[:, :, 8] > 0.21) | (rng.random(y.shape) < 0.04)
    return x[keep], y[keep]


def train():
    bank = training_bank()
    x, y = map(np.concatenate, zip(*(batch(bank) for _ in range(260))))
    net = MLPClassifier(
        hidden_layer_sizes=(36, 16),
        batch_size=512,
        max_iter=60,
        early_stopping=True,
        random_state=701,
        learning_rate_init=0.004,
    )
    net.fit(x, y)
    print(len(y), net.n_iter_, net.validation_scores_[-1])
    layers = [
        {"weights": np.round(w.T, 6).tolist(), "bias": np.round(b, 6).tolist()}
        for w, b in zip(net.coefs_, net.intercepts_)
    ]
    Path("chord-model.json").write_text(
        json.dumps({"ratios": ratios.tolist(), "layers": layers}, separators=(",", ":"))
        + "\n"
    )


if __name__ == "__main__":
    train()

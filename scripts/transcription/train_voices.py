"""Train a per-peak verifier from Guitar-TECHS direct inputs.

Run inside the prepared scratch folder. See scripts/transcription/README.md.
The optimizer has a fixed budget. Evaluation does not update the weights."""

import json
from pathlib import Path

import numpy as np
from sklearn.neural_network import MLPClassifier

rng = np.random.default_rng(6387)
rate = 48000
window = 4096
fft = 8192
step = rate / fft
grid = np.arange(1, 21) * 0.5
ratios = np.r_[
    grid,
    [1 / 3, 1 / 4, 2 / 3, 4 / 3, 5 / 3],
    (np.array([0.5, 1, 2, 3])[:, None] * 2 ** (np.array([-2, -1, 1, 2]) / 12)).ravel(),
]


def features(spectra, keys):
    b = 440 * 2 ** ((keys - 69) / 12) / step
    center = np.rint(b[:, None] * ratios).astype(int)
    ix = np.arange(len(keys))[:, None]
    scale = np.amax(spectra[:, :850], axis=1, keepdims=True)
    s = spectra / np.maximum(scale, 0.00001)
    power = np.log1p(s[ix, center] * 100) / np.log(101)
    harmonics = center[:, : len(grid)]
    # Frequency residual from the two bins flanking the nominal harmonic.
    residual = np.log((s[ix, harmonics + 1] + 0.002) / (s[ix, harmonics - 1] + 0.002))
    actual = np.clip(residual, -1.5, 1.5) + (harmonics - b[:, None] * grid) * 0.65
    return np.c_[power, actual * power[:, : len(grid)], (keys - 60) / 36]


def bank(path):
    notes = {}
    for item in json.loads((path / "manifest.json").read_text()):
        raw = np.fromfile(path / item["path"], dtype="<f4")[item["onset"] :]
        raw = raw[:11520] / np.std(raw[:6000])
        notes[(item["pickup"], 6 - item["string"], item["fret"])] = raw
    return notes


positions = np.arange(window, dtype=np.float32)
win = np.hanning(window)


def examples(notes, count):
    sources = list(dict.fromkeys(k[0] for k in notes))
    strings = np.array([40, 45, 50, 55, 59, 64])
    for _ in range(count):
        # Randomize fret patterns, pick order, pitch drift, attack age and
        # relative level. Sample standard, all-fourths and drop-D variants.
        data = np.zeros((200, window))
        keys = []
        for row in data:
            player = sources[rng.integers(len(sources))]
            size = rng.choice([1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6])
            selected = np.sort(rng.choice(6, size=size, replace=False))
            capo = rng.integers(0, 14)
            offset = rng.integers(-3, 4) + rng.normal(0, 0.08)
            mode = rng.integers(3)
            targets = []
            age = rng.uniform(0.064, 0.197) * rate
            spacing = rng.uniform(-0.009, 0.009) * rate
            for i in selected:
                position = (
                    rng.integers(20)
                    if rng.random() < 0.13
                    else (0 if rng.random() < 0.13 else capo + rng.integers(5))
                )
                shift = (
                    1 if mode == 1 and i >= 4 else (-2 if mode == 2 and i == 0 else 0)
                )
                targets.append(int(strings[i] + position + round(offset) + shift))
                y = notes[player, i, position]
                speed = 2 ** ((offset + shift + rng.normal(0, 0.065)) / 12)
                idx = (positions + (age - window) + spacing * (i - 2.5)) * speed
                v = idx.astype(np.int32)
                mask = (v >= 0) & (v + 1 < len(y))
                v = v[mask]
                row[mask] += rng.uniform(0.16, 1.0) * (
                    y[v] + (idx[mask] - v) * (y[v + 1] - y[v])
                )
            keys.append(targets)
        spectrum = abs(np.fft.rfft(data * win, n=fft))
        # Vary brightness to avoid identifying the player or pickup.
        spectrum *= (1 + np.arange(spectrum.shape[1])[None, :] * 0.02) ** rng.uniform(
            -0.65, 0.65, (len(data), 1)
        )
        pitches = np.arange(35, 86)
        bins = np.rint(440 * 2 ** ((pitches - 69) / 12) / step).astype(int)
        spec = spectrum[:, bins]
        positives = np.array([np.isin(pitches, k) for k in keys])
        # Learn both true notes and confusing neighbors of loud harmonics.
        ix, jx = np.nonzero(
            (spec > 0.08 * spectrum[:, :850].max(axis=1, keepdims=True))
            | (positives & (spec > 0.02 * spectrum[:, :850].max(axis=1, keepdims=True)))
        )
        yield features(spectrum[ix], pitches[jx]), positives[ix, jx]


def main():
    techs = bank(Path("techs"))
    x, y = map(np.concatenate, zip(*examples(techs, 75)))
    model = MLPClassifier(
        hidden_layer_sizes=(32, 12),
        max_iter=42,
        learning_rate_init=0.003,
        early_stopping=True,
        random_state=912,
        batch_size=512,
    )
    model.fit(x, y)
    print("Training candidates", len(y), "iterations", model.n_iter_)
    layers = [
        {"weights": np.round(w.T, 6).tolist(), "bias": np.round(b, 6).tolist()}
        for w, b in zip(model.coefs_, model.intercepts_)
    ]
    Path("voice-model.json").write_text(
        json.dumps({"ratios": ratios.tolist(), "layers": layers}, separators=(",", ":"))
        + "\n"
    )
    egfx = bank(Path("."))
    x, y = map(np.concatenate, zip(*examples(egfx, 10)))
    v = model.predict_proba(x)[:, 1]
    for p in [0.5, 0.7, 0.85, 0.95, 0.99]:
        print(p, "precision", np.mean(y[v > p]), "recall", np.mean(v[y] > p))


if __name__ == "__main__":
    main()

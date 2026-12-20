"""Controlled mixtures of independently picked notes. Run under scratch/chords."""

import json
from pathlib import Path

import numpy as np

# Fret numbers from low E to high E. None mutes a string.
X = None
shapes = {
    "fifth": [X, 3, 5, X, X, X],
    "octave": [5, X, 7, X, X, X],
    "unison": [X, X, X, X, 5, 0],
    "semitone": [X, X, X, 5, 0, X],
    "third": [X, X, 5, 4, X, X],
    "power": [0, 2, 2, X, X, X],
    "triad": [X, X, X, 5, 5, 3],
    "D": [X, X, 0, 2, 3, 2],
    "A": [X, 0, 2, 2, 2, 0],
    "C": [X, 3, 2, 0, 1, 0],
    "Em": [0, 2, 2, 0, 0, 0],
    "G": [3, 2, 0, 0, 0, 3],
    "barre": [1, 3, 3, 2, 1, 1],
    "Am9": [5, X, 5, 5, 5, 7],
}
notes = {x["path"]: x for x in json.loads(Path("../manifest.json").read_text())}
Path("notes").mkdir(exist_ok=True)
manifest = []
for pickup in ("Neck", "Bridge"):
    for step in (0, 12):
        for name, shape in shapes.items():
            target = []
            mix = np.zeros(11520, dtype="<f4")
            for idx, fret in enumerate(shape):
                if fret is None:
                    continue
                path = f"notes/{pickup}-{6 - idx}-{fret}.f32"
                item = notes[path]
                audio = np.fromfile(Path("..") / path, dtype="<f4")[item["onset"] :]
                offset = len(target) * step * 48
                mix[offset:] += audio[: len(mix) - offset] * 0.14
                target.append(item["midi"])
            assert max(abs(mix)) < 1
            path = f"notes/{pickup}-{step}-{name}.f32"
            mix.tofile(path)
            manifest.append(
                {
                    "path": path,
                    "pickup": pickup,
                    "step": step,
                    "name": name,
                    "onset": 0,
                    "target": target,
                    "positions": [-1 if f is None else f for f in shape],
                }
            )
Path("manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")

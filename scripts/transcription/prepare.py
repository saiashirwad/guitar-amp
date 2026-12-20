"""Read EGFxSet Clean.zip in the scratch directory. Write only local PCM."""

import hashlib
import io
import json
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import soundfile as sf

archive = Path("Clean.zip")
with archive.open("rb") as stream:
    assert hashlib.file_digest(stream, "sha256").hexdigest() == (
        "baa01d1d040c044eef81453e2c96c560722ed8e26736aff52a9490bfd94d3aaa"
    )
out = Path("notes")
out.mkdir(exist_ok=True)
manifest = []
with ZipFile(archive) as z:
    for pickup in ("Neck", "Bridge"):
        for string, base in enumerate([64, 59, 55, 50, 45, 40], start=1):
            for fret in range(20):
                name = f"{pickup}/{string}-{fret}"
                samples, rate = sf.read(io.BytesIO(z.read(f"Clean/{name}.wav")))
                assert rate == 48000 and samples.ndim == 1
                # Alignment only. Never scale a clip based on its future peak.
                onset = int(np.argmax(np.abs(samples) > 0.03 * np.max(np.abs(samples))))
                stop = onset + 11520  # 240 ms
                assert stop <= len(samples)
                path = out / (name.replace("/", "-") + ".f32")
                samples[:stop].astype("<f4").tofile(path)
                manifest.append(
                    {
                        "path": str(path),
                        "pickup": pickup,
                        "string": string,
                        "fret": fret,
                        "midi": base + fret,
                        "onset": onset,
                    }
                )
Path("manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")

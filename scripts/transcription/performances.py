"""Prepare local GuitarSet pickup mixes and note labels from the repo root.

Requires Python 3.11+, curl and ffmpeg. GuitarSet 1.1.0 by Q. Xi, R. Bittner,
J. Pauwels, X. Ye and J. P. Bello, https://zenodo.org/records/3371780
(CC BY 4.0, https://creativecommons.org/licenses/by/4.0/). Audio is resampled
without trimming or gain adjustment. MIDI pitches are rounded to semitones.
"""

import hashlib
import json
import subprocess
import sys
from pathlib import Path
from zipfile import ZipFile

OUT = Path(".check/performances")
# Pair comping with soloing for each player. Avoid GuitarSet issues #4 and #5.
TAKES = (
    "00_Rock1-130-A",
    "01_Jazz2-110-Bb",
    "02_SS1-68-E",
    "03_Funk1-97-C",
    "04_BN2-166-Ab",
    "05_Rock3-148-C",
)


# Separate songs by the same players for a final check after tuning.
VALIDATION = (
    "00_Jazz3-137-Eb",
    "01_BN1-147-Gb",
    "02_Funk2-119-G",
    "03_Rock2-85-F",
    "04_SS3-84-Bb",
    "05_Jazz1-130-D",
)


def archive(name, checksum):
    path = OUT / name
    if not path.exists():
        url = f"https://zenodo.org/records/3371780/files/{name}"
        subprocess.run(["curl", "-fL", "--remove-on-error", "-o", path, url], check=True)
    with path.open("rb") as stream:
        if hashlib.file_digest(stream, "md5").hexdigest() != checksum:
            raise ValueError(f"Checksum mismatch for {path}")
    return ZipFile(path)


def labels(jams, duration):
    notes = []
    for track in jams["annotations"]:
        if track["namespace"] != "note_midi":
            continue
        index = int(track["annotation_metadata"]["data_source"])
        base = (40, 45, 50, 55, 59, 64)[index]
        for event in track["data"]:
            key = round(event["value"])
            start = event["time"]
            end = min(start + event["duration"], duration)
            if not (0 <= start < end and 0 <= key - base <= 24):
                raise ValueError(f"Invalid event on string {6 - index}: {event}")
            notes.append(
                dict(start=start, end=end, key=key, string=6 - index, fret=key - base)
            )
    return sorted(notes, key=lambda n: n["start"])


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    validation = "--validation" in sys.argv
    manifest = []
    with (
        archive("annotation.zip", "b39b78e63d3446f2e54ddb7a54df9b10") as jams,
        archive("audio_mono-pickup_mix.zip", "aecce79f425a44e2055e46f680e10f6a") as audio,
    ):
        for take in (VALIDATION if validation else TAKES):
            player, tune = take.split("_")
            for mode in ("comp", "solo"):
                name = f"{take}_{mode}"
                path = OUT / f"{name}.f32"
                subprocess.run(
                    [
                        "ffmpeg", "-v", "error", "-y", "-i", "pipe:0",
                        "-ac", "1", "-ar", "48000", "-f", "f32le", path,
                    ],
                    input=audio.read(f"{name}_mix.wav"),
                    check=True,
                )
                duration = path.stat().st_size / (48000 * 4)
                manifest.append({
                    "id": name,
                    "player": player,
                    "style": tune.split("-")[0].rstrip("123"),
                    "mode": mode,
                    "path": str(path),
                    "duration": duration,
                    "notes": labels(json.loads(jams.read(f"{name}.jams")), duration),
                })
    output = "validation.json" if validation else "manifest.json"
    (OUT / output).write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    main()

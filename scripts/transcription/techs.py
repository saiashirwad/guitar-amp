"""Prepare an Guitar-TECHS isolated-note set. Run in its own directory."""

import hashlib
import io
import json
from pathlib import Path
from zipfile import ZipFile

import mido
import numpy as np
import soundfile as sf

HASHES = {
    "P1": "130592ae5555476ea8e4070c0f3421794ef8b5e252dfa780745d07eedd0eb4a4",
    "P2": "d6b54e40d22113d6c0a663165cb2af63735897a35bb45fc6d0ed49c944b548d9",
}


def attack(audio, nominal):
    # The old note can still be ringing at the start of the search interval.
    # Find the steepest 5 ms RMS increase near the nominal beat.
    start = max(0, nominal - 12000)
    block = audio[start : nominal + 12000]
    rms = np.sqrt(np.mean(block.reshape(-1, 240) ** 2, axis=1))
    peak = int(np.argmax(np.diff(rms, prepend=0)))
    near = max(0, (peak - 1) * 240)
    threshold = np.max(np.abs(block[near : (peak + 1) * 240])) * 0.15
    return start + near + int(np.argmax(np.abs(block[near:]) > threshold))


def read_player(player):
    stem = f"{player}_singlenotes"
    archive = Path(stem + ".zip")
    with archive.open("rb") as stream:
        assert hashlib.file_digest(stream, "sha256").hexdigest() == HASHES[player]
    with ZipFile(archive) as z:
        raw = z.read(f"{stem}/audio/directinput/directinput_allsinglenotes.wav")
        audio, sr = sf.read(io.BytesIO(raw))
        midi = mido.MidiFile(
            file=io.BytesIO(z.read(f"{stem}/midi/midi_allsinglenotes.mid"))
        )
    assert sr == 48000 and len(audio) == sr * 552
    if audio.ndim == 2:
        audio = audio.mean(axis=1)
    events = []
    time = 0
    for msg in midi:
        time += msg.time
        if msg.type == "note_on" and msg.velocity:
            events.append((time, msg.note))
    # Original order is low E through high E, 23 consecutive frets per string.
    missing = []
    for i in range(138):
        string = 6 - i // 23
        fret = i % 23
        pitch = [40, 45, 50, 55, 59, 64][i // 23] + fret
        if not any(abs(t - 4 * i) < 0.35 and n == pitch for t, n in events):
            missing.append(i)
        if fret >= 20:
            continue
        pos = attack(audio, i * 4 * sr)
        start = max(0, pos - 240)
        path = f"notes/{player}-{string}-{fret}.f32"
        audio[start : pos + 11520].astype("<f4").tofile(path)
        yield {
            "path": path,
            "pickup": player,
            "string": string,
            "fret": fret,
            "midi": pitch,
            "onset": pos - start,
        }
    # Keep P2's open D calibration recording despite a missing pickup event.
    assert missing == ([] if player == "P1" else [46])


Path("notes").mkdir(exist_ok=True)
manifest = [x for p in HASHES for x in read_player(p)]
Path("manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")

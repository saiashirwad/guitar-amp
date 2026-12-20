"""Score only steady played major triads on strings 1-3 of Guitar-TECHS Set1_maj."""

import hashlib
import json
import struct
import subprocess
import zlib
from pathlib import Path

import mido
import soundfile as sf

# Local header offsets and compressed sizes within the pinned Zenodo release.
MEMBERS = {
    "P1": [
        (
            "mid",
            37332,
            1101,
            "d1e93e069570124d09f59c5d2c3474a8d8f7bcd7b83e43cb28ddd66bcf4bdc5b",
        ),
        (
            "wav",
            963546940,
            18171827,
            "620e76125b9623d8256e504962f36e534a0e483ae0f602c63ec0d9e66a98ab9b",
        ),
    ],
    "P2": [
        (
            "mid",
            36299,
            995,
            "c06426dbf2bcf60bf89dcfa8069ba92567e8ea7b19bd1de9784d2b966a61bdbd",
        ),
        (
            "wav",
            1131971192,
            18824645,
            "23271539882e3e868f58ba42b63304a46700109a99a4165ac370af8788c1da85",
        ),
    ],
}


def download(player):
    url = f"https://zenodo.org/api/records/14963133/files/{player}_chords.zip/content"
    for ext, start, size, digest in MEMBERS[player]:
        path = Path(f"{player}.{ext}")
        if not path.exists():
            data = subprocess.check_output(
                [
                    "curl",
                    "--retry",
                    "2",
                    "--max-filesize",
                    str(size + 257),
                    "-LfsS",
                    "-r",
                    f"{start}-{start + size + 256}",
                    url,
                ]
            )
            offset = 30 + sum(struct.unpack_from("<2H", data, 26))
            path.write_bytes(zlib.decompress(data[offset : offset + size], -15))
        assert hashlib.sha256(path.read_bytes()).hexdigest() == digest


def active(track, beat):
    tick = 0
    notes = set()
    for event in track:
        tick += event.time
        if tick > 960 * beat:
            break
        if event.type == "note_on" and event.velocity:
            notes.add(event.note)
        elif event.type in ("note_off", "note_on"):
            notes.discard(event.note)
    return sorted(notes)


def examples(player, count):
    download(player)
    midi = mido.MidiFile(f"{player}.mid")
    assert midi.ticks_per_beat == 960
    assert [t.name for t in midi.tracks[1:]] in (list("eBGDAE"), list("eBG"))
    assert [e.tempo for e in midi if e.type == "set_tempo"] == [1000000]
    audio, sr = sf.read(f"{player}.wav")
    assert sr == 48000
    if audio.ndim == 2:
        audio = audio.mean(axis=1)
    for i in range(count):
        beat = i * 4
        notes = [active(t, beat + 0.5) for t in midi.tracks[1:]]
        if notes != [active(t, beat + 1) for t in midi.tracks[1:]]:
            continue
        if list(map(len, notes)) != [1, 1, 1] + [0] * (len(notes) - 3):
            continue
        target = [t[0] for t in reversed(notes[:3])]
        if not any({(p - root) % 12 for p in target} == {0, 4, 7} for root in target):
            continue
        positions = [-1, -1, -1] + [p - b for p, b in zip(target, [55, 59, 64])]
        path = f"notes/{player}-{i}.f32"
        start = max(0, beat * sr - 72000)
        audio[start : beat * sr + 24000].astype("<f4").tofile(path)
        yield {
            "path": path,
            "pickup": player,
            "name": "major",
            "onset": beat * sr - start,
            "checkpoints": [500],
            "target": target,
            "positions": positions,
        }


Path("notes").mkdir(exist_ok=True)
manifest = list(examples("P1", 38)) + list(examples("P2", 39))
Path("manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")

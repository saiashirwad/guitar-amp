"""Aggregate local evidence without publishing audio or model predictions per take."""

import json
import math
from pathlib import Path
from statistics import median

import numpy as np

OPEN = [64, 59, 55, 50, 45, 40]  # first string to sixth


def lines(path):
    return [json.loads(line) for line in Path(path).read_text().splitlines()]


def played(row):
    return [
        base + fret for base, fret in zip(reversed(OPEN), row["frets"]) if fret >= 0
    ]


def candidates(midi):
    return [
        (string, midi - base)
        for string, base in enumerate(OPEN, 1)
        if 0 <= midi - base < 20
    ]


def identify(row, prior):
    if not row["B"]:
        return None, False
    costs = []
    for string, fret in candidates(row["pitches"][0]):
        predicted = prior[string] * 2 ** (fret / 6)
        costs.append((abs(math.log(row["B"] / predicted)), (string, fret)))
    if not costs:
        return None, False
    costs.sort()
    loss, best = costs[0]
    # An illustrative abstention rule, not a calibrated probability.
    clear = loss < math.log(1.25) and (
        len(costs) == 1 or costs[1][0] - loss > math.log(1.35)
    )
    return best, clear


def calibrate(data, window, pooled):
    prior = {}
    for string in range(1, 7):
        anchor = [
            x
            for x in data
            if x["string"] == string
            and x["fret"] == 0
            and (pooled or x["ms"] == window)
            and x["pitches"] == [OPEN[string - 1]]
            and x["B"]
        ]
        prior[string] = median(x["B"] for x in anchor)
    return prior


def positions(data, window, pooled):
    prior = calibrate(data, window, pooled)
    test = [x for x in data if x["ms"] == window and x["fret"] > 0]
    assert len(test) == 114
    hit = kept = kept_hit = ambiguous = ambiguous_hit = 0
    for x in test:
        choice, clear = identify(x, prior)
        correct = choice == (x["string"], x["fret"])
        hit += correct
        kept += clear
        kept_hit += clear and correct
        if len(candidates(x["midi"])) > 1:
            ambiguous += 1
            ambiguous_hit += correct
    return {
        "n": len(test),
        "exact": hit,
        "multipleCandidates": ambiguous,
        "exactMultiple": ambiguous_hit,
        "kept": kept,
        "keptExact": kept_hit,
    }


def pct(data):
    return dict(
        zip(("p50", "p95"), (round(float(x), 3) for x in np.percentile(data, [50, 95])))
    )


def singles(folder):
    labels = json.loads(Path(folder, "manifest.json").read_text())
    targets = {x["path"]: [x["midi"]] for x in labels}
    listener = lines(Path(folder, "listener.jsonl"))
    fits = lines(Path(folder, "stretch.jsonl"))
    assert len(listener) == 1920 and len(fits) == 960
    out = {}
    for source in sorted({x["pickup"] for x in labels}):
        data = [x for x in fits if x["pickup"] == source]
        result = {}
        for mode in ("solo", "poly"):
            rows = [
                x
                for x in listener
                if x["mode"] == mode and x["path"].startswith("notes/" + source + "-")
            ]
            final = [x for x in rows if x["ms"] == 240]
            assert len(final) == 120
            times = [x["firstCorrectMs"] for x in final if "firstCorrectMs" in x]
            result[mode] = {
                "n": len(final),
                "exactFirst": sum(x.get("first") == targets[x["path"]] for x in final),
                "everExact": len(times),
                "firstExactMs": pct(times),
                "exactAt": {
                    ms: sum(
                        x["pitches"] == targets[x["path"]]
                        for x in rows
                        if x["ms"] == ms
                    )
                    for ms in (40, 80, 160, 240)
                },
            }
        result["openCalibration"] = {
            ms: positions(data, ms, False) for ms in (40, 80, 160, 240)
        }
        result["pooledOpenCalibration40"] = positions(data, 40, True)
        out[source] = result
    return out


def v9_notes(rows):
    pitch = exact = silent = extra = exact_fretted = 0
    for x in rows:
        correct = played(x) == [x["midi"]]
        pitch += correct
        silent += not played(x)
        extra += len(played(x)) > 1
        tab = correct and x["frets"][-x["string"]] == x["fret"]
        exact += tab
        exact_fretted += tab and x["fret"] > 0
    return {
        "n": len(rows),
        "pitch": pitch,
        "exact": exact,
        "silent": silent,
        "multiple": extra,
        "frettedOnly": sum(x["fret"] > 0 for x in rows),
        "exactFretted": exact_fretted,
    }


def chords(rows, ms, name=None):
    score = {}
    subset = [x for x in rows if x["ms"] == ms and (not name or x["name"] == name)]
    for method in ("poly", "v9"):
        tp = fp = fn = exact = 0
        for row in subset:
            pitches = set(played(row) if method == "v9" else row["poly"])
            expected = set(row["target"])
            tp += len(pitches & expected)
            fp += len(pitches - expected)
            fn += len(expected - pitches)
            exact += expected == pitches
        score[method] = {"exactSet": exact, "tp": tp, "fp": fp, "fn": fn}
    return dict(
        n=len(subset), **score, v9Tab=sum(x["frets"] == x["positions"] for x in subset)
    )


def join(folder):
    rows = lines(Path(folder, "shadow.jsonl"))
    poly = {
        (x["path"], x["ms"]): x["pitches"]
        for x in lines(Path(folder, "listener.jsonl"))
        if x["mode"] == "poly"
    }
    for x in rows:
        x["poly"] = poly[x["path"], x["ms"]]
    return rows


shadow = lines("shadow.jsonl")
mixed = join("chords")
triads = join("triads")
assert len(shadow) == 480 and len(mixed) == 112 and len(triads) == 69
print(
    json.dumps(
        {
            "singles": {**singles("."), **singles("techs")},
            "v9EGFxSet": {
                ms: v9_notes([x for x in shadow if x["ms"] == ms]) for ms in (80, 240)
            },
            "v9EGFxSetMs": {k: pct([x[k] for x in shadow]) for k in ["raw", "wall"]},
            "chords": {ms: chords(mixed, ms) for ms in (80, 240)},
            "performed500": chords(triads, 500),
            "performers500": {
                p: chords([x for x in triads if x["pickup"] == p], 500)
                for p in ("P1", "P2")
            },
            "shapes240": {
                name: chords(mixed, 240, name)
                for name in sorted({x["name"] for x in mixed})
            },
        },
        indent=2,
    )
)

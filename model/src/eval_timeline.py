"""Timing feedback ("when in the sign is it off") and the timeline strip: calibration and a check.

Per time step (24), each part's deviation is divided by its flag threshold, exactly as
`timeline()` in app/src/lib/diagnose.js. A step's strip colour comes from its worst part.

1. Colour bands, from the VALIDATION signers' own signs:
   amber = 90th percentile of a genuine step, red = 99th percentile.
2. Check on the TEST signers: how often genuine vs wrong-sign steps get each colour.
3. Timing check (synthetic, test signers): push one finger (or the hand position) off in one third
   of a genuine clip, and see whether `when_off()` names that third.

Run from model/:  python src/eval_timeline.py
"""
import json

import numpy as np

from diagnostics import (APP_DIR, COMPONENTS, DATA_DIR, EPS, FINGER_COLS, FINGERS, LOCATION, MODEL_DIR, TO_FACE,
                         diagnose, from_json, movement_path)

WHEN_RATIO = 1.25  # same as diagnose.js


def timeline(x, t):
    z = np.abs(x - t["mean"]) / (t["std"] + EPS)  # 24 x 64
    steps = {f: z[:, FINGER_COLS[f]].mean(axis=1) / t["thresholds"][f] for f in FINGERS}
    steps["position"] = z[:, LOCATION + TO_FACE].mean(axis=1) / t["thresholds"]["position"]
    pz = np.abs(movement_path(x) - t["path_mean"]) / (t["path_std"] + EPS)
    steps["movement"] = pz.mean(axis=1) / t["thresholds"]["movement"]
    return steps  # part -> 24 values


def worst(steps):
    return np.max(np.stack([steps[c] for c in COMPONENTS]), axis=0)


def when_off(series):
    n = len(series)
    thirds = [series[(k * n) // 3:((k + 1) * n) // 3].mean() for k in range(3)]
    k = int(np.argmax(thirds))
    return "throughout" if thirds[k] < WHEN_RATIO * min(thirds) else ["start", "middle", "end"][k]


def main():
    tr, va, te = (np.load(DATA_DIR / f"dataset_{s}.npz") for s in ("train", "val", "test"))
    signs = [str(s) for s in tr["signs"]]
    raw = json.loads((APP_DIR / "public" / "models" / "templates.json").read_text())
    templates = {s: from_json(raw[s]) for s in signs}
    rng = np.random.default_rng(0)

    # 1. bands from genuine validation steps
    val_steps = np.concatenate([worst(timeline(x, templates[signs[int(y)]])) for x, y in zip(va["X"].astype(np.float64), va["y"])])
    amber, red = (float(np.percentile(val_steps, p)) for p in (90, 99))

    # 2. test signers: genuine vs wrong sign
    def shares(xs_targets):
        v = np.concatenate([worst(timeline(x, templates[t])) for x, t in xs_targets])
        return {"green": round(float(np.mean(v < amber)), 3), "amber": round(float(np.mean((v >= amber) & (v < red))), 3),
                "red": round(float(np.mean(v >= red)), 3)}
    genuine = [(x, signs[int(y)]) for x, y in zip(te["X"].astype(np.float64), te["y"])]
    wrong = []
    for x, y in zip(te["X"].astype(np.float64), te["y"]):
        other = int(rng.integers(len(signs) - 1))
        wrong.append((x, signs[other + (other >= int(y))]))

    # 3. synthetic timing check: shift one part in one third by 3 of its template std
    hits, flagged, n = 0, 0, 0
    pick = rng.choice(len(genuine), 1500, replace=False)
    for k in pick:
        x, sign = genuine[k]
        t = templates[sign]
        part = str(rng.choice(FINGERS + ["position"]))
        third = int(rng.integers(3))
        cols = FINGER_COLS[part] if part in FINGERS else LOCATION + TO_FACE
        rows = slice(third * 8, third * 8 + 8)
        bad = x.copy()
        bad[rows, cols] += 3 * (t["std"][rows][:, cols]) * rng.choice([-1, 1], size=len(cols))
        n += 1
        if part in [i["component"] for i in diagnose(bad, t)["issues"]]:
            flagged += 1
            hits += when_off(timeline(bad, t)[part]) == ["start", "middle", "end"][third]

    report = {
        "bands_from_val": {"amber_at": round(amber, 3), "red_at": round(red, 3)},
        "test_genuine_steps": shares(genuine),
        "test_wrong_sign_steps": shares(wrong),
        "timing_check": {"clips": n, "part_flagged": round(flagged / n, 3), "right_third_when_flagged": round(hits / max(flagged, 1), 3)},
    }
    (MODEL_DIR / "artifacts" / "results" / "timeline_eval.json").write_text(json.dumps(report, indent=1))
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()

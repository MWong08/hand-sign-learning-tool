"""Prepare the app's content files from the model side.

1. Reference videos (IR FR3: "a correct-sign reference for each target sign").
   For each sign, choose the best of the kept PopSign val clips (data/reference_candidates/):
     - prefer clips with at least MIN_HAND_FRAMES frames with a detected hand (a complete,
       visible demonstration) AND that the deployed model recognises as that sign (p >= 0.5);
       failing that, a recognised clip; failing that, any clip;
     - within that group, the clip the model recognises most confidently,
     - ties broken towards a typical sign length (TYPICAL_FRAMES) rather than long, hesitant clips.
   (An earlier rule, "highest share of active frames with a hand", favoured very short clips:
   11 of 50 had <8 hand frames or a model probability <0.5. See DEVLOG 2026-10-25.)
   Then compress it for the browser: H.264 MP4, 480 px tall, no audio, ~50-150 KB.
   Output: ../app/public/reference/{sign}.mp4
   A different clip can be forced per sign with --pick sign=filename.
   The clip already in use (sources.json) is kept unless --reselect, so the clip that was tested
   and used in UAT doesn't change.

   More signers (--extra N, default 2): N more clips per sign, each from a DIFFERENT signer than
   the main clip and each other, so learners see how the sign varies between people (speed, size,
   hand height) and the "Which video shows..." exercise can't be answered by remembering one clip.
   They are chosen from ALL the sign's val clips (~130-160 from 8 signers), scored from the
   extracted landmarks. An extra clip must be a GOOD, TYPICAL performance of the same sign as the
   main clip, so that copying it exactly would be marked Correct with nothing to fix:
     - the deployed model is confident it is the sign (p >= EXTRA_MIN_PROB),
     - a complete, normal-length demonstration (MIN_HAND_FRAMES to EXTRA_MAX_FRAMES hand frames),
     - signed with the same hand as the main clip (no mirror-image version),
     - no part flagged by the app's feedback (each component's deviation from the sign's template
       under its "thing to fix" threshold, diagnostics.py), and overall at least as close to the
       average signer as the median real signer (closeness 100 in the app).
   The best such clip per signer, best first. Signs with fewer good clips get fewer (or none):
   a doubtful clip is left out rather than shown. Only val clips: test signers stay unseen. Clips not kept locally are
   fetched from the PopSign server one file at a time: the val tar's headers are read with HTTP
   range requests to find the file, then only its bytes are downloaded (not the ~0.9 GB tar).
   Output: ../app/public/reference/{sign}-2.mp4, {sign}-3.mp4, ...

2. Vocabulary: copies config/vocabulary.json to ../app/public/vocabulary.json, so the app's
   units and labels come from the same file as the model's class list, adding each sign's number
   of reference clips ("clips").

PopSign v1.0 is CC BY 4.0: the app must credit it wherever the clips are shown.

Run from model/:  python src/prepare_app_assets.py
"""
import argparse
import json
import os
import shutil
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import certifi
import imageio_ffmpeg
import numpy as np
import requests

import diagnostics as D
import preprocess as P

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
MIN_HAND_FRAMES = 8
EXTRA_MIN_PROB = 0.9  # extra clips: the model must be confident it is the sign
EXTRA_MAX_FRAMES = 45  # ... and not a long, hesitant clip (the main clips have 7-34 hand frames)
TYPICAL_FRAMES = 18   # median trimmed sign length at 15 fps
DEPLOYED_MODEL = "transformer_crop"

MODEL_DIR = Path(__file__).resolve().parent.parent
CANDIDATES = MODEL_DIR / "data" / "reference_candidates"
APP_PUBLIC = MODEL_DIR.parent / "app" / "public"
TAR_URL = "https://signdata.cc.gatech.edu/data/popsign_v1_0/game/val/{sign}.tar"


def signer_of(name):
    """signer id from a PopSign file name, e.g. 4a.8005-hello-2022_12_30_....mp4 -> 4a.8005"""
    return name.split("-")[0]


def clip_quality(sign, label, candidates, model, forms=None):
    """{video file name: (hand frames, model probability for the sign)} for the candidate clips
    (candidates=None: every val clip of the sign). forms: a dict filled with
    {name: (signing hand slot, typical form?)} (see typical_form)"""
    with np.load(P.LANDMARK_DIR / "val" / f"{sign}.npz") as d:
        names = [str(n) for n in d["names"]]
        off, hands, pose, w, h = d["offsets"], d["hands"], d["pose"], d["width"], d["height"]
    wanted = names if candidates is None else [n for n in names if n in candidates]
    hand_frames, xs = {}, {}
    for name in wanted:
        i = names.index(name)
        hh, pp = hands[off[i]:off[i + 1]], pose[off[i]:off[i + 1]]
        hand_frames[name] = int((~np.isnan(hh[:, :, P.WRIST, 0].astype(np.float32))).any(axis=1).sum())
        x = P.preprocess_video(hh, pp, int(w[i]), int(h[i]))
        if x is not None:
            xs[name] = x
        if forms is not None:
            slot = int((~np.isnan(hh[:, :, P.WRIST, 0].astype(np.float32))).sum(axis=0).argmax())
            forms[name] = (slot, x is not None and typical_form(x, TEMPLATES[sign]))
    probs = {}
    if xs:  # one batch per sign instead of one prediction per clip
        batch = model.predict(np.stack(list(xs.values())), verbose=0)[:, label]
        probs = dict(zip(xs, map(float, batch)))
    return {n: (hand_frames[n], probs.get(n, 0.0)) for n in wanted}


def best_clip(quality):
    """quality: {name: (hand_frames, prob)}. Recognisable first, then long enough, then most confident."""
    tiers = [
        {n: q for n, q in quality.items() if q[0] >= MIN_HAND_FRAMES and q[1] >= 0.5},
        {n: q for n, q in quality.items() if q[1] >= 0.5},
        quality,
    ]
    group = next(t for t in tiers if t)
    return max(group, key=lambda n: (round(group[n][1], 2), -abs(group[n][0] - TYPICAL_FRAMES)))


TEMPLATES = {}  # sign -> template (diagnostics.from_json), loaded in main()


def typical_form(x, t):
    """True if the app's feedback would flag nothing in this performance (each component under its
    threshold) and it is at least as close to the template as the median real signer."""
    dev = D.deviations(x, t)
    if any(dev[c] > t["thresholds"][c] for c in D.COMPONENTS):
        return False
    return float(np.mean([dev[c] for c in D.COMPONENTS])) <= t["overall_p50"]


def rank_key(q):
    return (round(q[1], 2), -abs(q[0] - TYPICAL_FRAMES))


def extra_clips(quality, forms, main, n):
    """up to n more clips that pass the extra-clip rule (see the header): the best clip of each
    other signer, best first. Fewer (or none) if fewer clips are good enough."""
    main_slot = forms[main][0]
    good = [k for k, (hf, prob) in quality.items()
            if prob >= EXTRA_MIN_PROB and MIN_HAND_FRAMES <= hf <= EXTRA_MAX_FRAMES
            and forms[k][0] == main_slot and forms[k][1]]
    used = {signer_of(main)}
    picks = []
    for name in sorted(good, key=lambda k: rank_key(quality[k]), reverse=True):
        if len(picks) < n and signer_of(name) not in used:
            used.add(signer_of(name))
            picks.append(name)
    return picks


def fetch_from_tar(sign, names, dest_dir):
    """Download only the named clips from the sign's val tar: walk its 512-byte headers with HTTP
    range requests (each header gives the next member's size, so the file contents are skipped),
    then fetch just the wanted members' bytes."""
    url = TAR_URL.format(sign=sign)
    wanted = set(names)
    dest_dir.mkdir(parents=True, exist_ok=True)
    with requests.Session() as http:
        http.verify = certifi.where()

        def get(start, length):
            # the server sometimes drops a kept-alive connection: retry on a fresh one
            for attempt in range(6):
                try:
                    r = http.get(url, headers={"Range": f"bytes={start}-{start + length - 1}", "Connection": "close"}, timeout=60)
                    if r.status_code == 206 and len(r.content) == length:
                        return r.content
                except requests.RequestException:
                    pass
                time.sleep(1 + 2 * attempt)
            raise RuntimeError(f"{sign}: could not read bytes {start}-{start + length - 1} of {url}")
        offset, long_name = 0, None
        while wanted:
            head = get(offset, 512)
            if len(head) < 512 or head == bytes(512):
                break  # end of archive
            size = int(head[124:136].split(b"\0")[0].strip() or b"0", 8)
            kind = head[156:157]
            data_at = offset + 512
            offset = data_at + -(-size // 512) * 512
            if kind == b"L":  # GNU long name: the next member's name is this member's data
                long_name = get(data_at, size).split(b"\0")[0].decode()
                continue
            if kind in (b"x", b"g"):  # pax headers: nothing needed from them
                continue
            name = long_name or (head[345:500].split(b"\0")[0] + b"/" + head[:100].split(b"\0")[0]).decode().lstrip("/")
            long_name = None
            base = name.rsplit("/", 1)[-1]
            if base in wanted:
                (dest_dir / base).write_bytes(get(data_at, size))
                wanted.discard(base)
    if wanted:
        raise RuntimeError(f"{sign}: not found in the val tar: {sorted(wanted)}")


def compress(src, dst):
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    subprocess.run([
        ffmpeg, "-y", "-loglevel", "error", "-i", str(src),
        "-vf", "scale=-2:480",          # 480 px tall, width keeps the aspect ratio
        "-c:v", "libx264", "-crf", "28", "-preset", "slow",
        "-pix_fmt", "yuv420p",          # plays in every browser
        "-movflags", "+faststart",      # starts playing before fully downloaded
        "-an", str(dst),                # no audio
    ], check=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pick", nargs="*", default=[], help="override: sign=video_file_name")
    ap.add_argument("--extra", type=int, default=2, help="more clips per sign, from other signers")
    ap.add_argument("--reselect", action="store_true", help="choose the main clips again (default: keep sources.json's)")
    args = ap.parse_args()
    overrides = dict(p.split("=", 1) for p in args.pick)

    vocab_file = MODEL_DIR / "config" / "vocabulary.json"
    vocab = json.loads(vocab_file.read_text(encoding="utf-8"))
    signs = [s["id"] for u in vocab["units"] for s in u["signs"]]

    templates = json.loads((APP_PUBLIC / "models" / "templates.json").read_text())
    TEMPLATES.update({k: D.from_json(v) for k, v in templates.items()})
    import tensorflow as tf
    model = tf.keras.models.load_model(MODEL_DIR / "artifacts" / "models" / f"{DEPLOYED_MODEL}.keras")

    out_dir = APP_PUBLIC / "reference"
    out_dir.mkdir(parents=True, exist_ok=True)
    sources_file = out_dir / "sources.json"
    kept = {} if args.reselect or not sources_file.exists() else json.loads(sources_file.read_text())["clips"]
    chosen, more, plans = {}, {}, {}
    for label, sign in enumerate(signs):
        local = {p.name for p in (CANDIDATES / sign).glob("*.mp4")}
        pick = overrides.get(sign) or kept.get(sign)
        if not pick:
            pick = best_clip(clip_quality(sign, label, local, model))
            compress(CANDIDATES / sign / pick, out_dir / f"{sign}.mp4")
        chosen[sign] = pick

        forms = {}
        quality = clip_quality(sign, label, None, model, forms)  # every val clip
        extras = extra_clips(quality, forms, pick, args.extra)
        plans[sign] = (pick, quality, extras, [n for n in extras if n not in local])

    # walking a tar's headers is thousands of small requests, so fetch several signs at once
    with ThreadPoolExecutor(max_workers=8) as pool:
        jobs = [pool.submit(fetch_from_tar, s, m, CANDIDATES / s) for s, (_, _, _, m) in plans.items() if m]
        for job in jobs:
            job.result()

    for sign, (pick, quality, extras, _) in plans.items():
        for k, name in enumerate(extras, start=2):
            compress(CANDIDATES / sign / name, out_dir / f"{sign}-{k}.mp4")
        for old in out_dir.glob(f"{sign}-*.mp4"):  # fewer clips than last time
            if int(old.stem.rsplit("-", 1)[1]) > len(extras) + 1:
                old.unlink()
        more[sign] = extras
        print(f"{sign}: main {signer_of(pick)} {quality.get(pick, ('?', 0))}; {len(extras)} more: "
              + ", ".join(f"{signer_of(n)} {quality[n][0]} frames p={quality[n][1]:.2f}" for n in extras))

    # the app's vocabulary, with each sign's number of reference clips: inserted into the copied
    # text ({"id": "hello", "clips": 3, "label": ...}) so the file keeps its one-line-per-sign layout
    text = vocab_file.read_text(encoding="utf-8")
    for sign in signs:
        text = text.replace(f'{{"id": "{sign}",', f'{{"id": "{sign}", "clips": {1 + len(more[sign])},', 1)
    (APP_PUBLIC / "vocabulary.json").write_text(text, encoding="utf-8")

    # record which original clip each reference video came from (for attribution / the report);
    # "clips" stays one per sign (reference_spans.py reads it), "more" lists {sign}-2, -3, ...
    sources_file.write_text(json.dumps({
        "dataset": "PopSign ASL v1.0 (Georgia Tech / DPAN), CC BY 4.0, https://signdata.cc.gatech.edu",
        "clips": chosen, "more": more}, indent=1))


if __name__ == "__main__":
    main()

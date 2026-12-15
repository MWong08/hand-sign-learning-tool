"""Compare the on-device model with a cloud multimodal model on the same unseen-signer clips.

Supervisor meeting 2 asked for a comparison with cloud models (accuracy, delay per sign, cost,
privacy, offline use). This script:

  fetch   download 2 test-signer clips per curriculum sign (100 clips) from the PopSign test tars,
          reading only the tar headers and the wanted members (HTTP range requests)
  local   run the deployed pipeline on each clip: MediaPipe landmarks -> preprocess -> transformer_crop,
          timing the landmark step and the model step separately
  cloud   send each clip, as video, to a Gemini model with the 50 sign names and ask for one answer;
          records the answer, the wall-clock delay and the token counts (needs GEMINI_API_KEY)
  report  accuracy / delay / cost table -> artifacts/results/cloud_comparison.{csv,md}

Clips come from the *test* signers, whom neither model has seen during training or calibration.
Taking the first clip of the first two signers in each tar (in tar order) avoids hand-picking.

Usage (from model/):  .venv/Scripts/python src/eval_cloud.py fetch|local|cloud|report [--model NAME]
"""
import argparse
import base64
import json
import os
import statistics
import sys
import time
from pathlib import Path

import certifi
import numpy as np
import requests

sys.path.insert(0, str(Path(__file__).resolve().parent))

MODEL_DIR = Path(__file__).resolve().parent.parent
CLIPS = MODEL_DIR / "data" / "cloud_eval"
RESULTS = MODEL_DIR / "artifacts" / "results"
TAR_URL = "https://signdata.cc.gatech.edu/data/popsign_v1_0/game/test/{sign}.tar"
PER_SIGN = 2
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"


def vocabulary():
    v = json.loads((MODEL_DIR / "config" / "vocabulary.json").read_text(encoding="utf-8"))
    signs = [s for u in v["units"] for s in u["signs"]]
    return [s["id"] for s in signs], {s["id"]: s["label"] for s in signs}


# ---------------------------------------------------------------- fetch

def walk_and_fetch(sign, dest):
    """First clip of each of the first PER_SIGN signers in the sign's test tar."""
    url = TAR_URL.format(sign=sign)
    http = requests.Session()
    http.verify = certifi.where()

    def get(start, length):
        for attempt in range(6):
            try:
                r = http.get(url, headers={"Range": f"bytes={start}-{start + length - 1}", "Connection": "close"}, timeout=60)
                if r.status_code == 206 and len(r.content) == length:
                    return r.content
            except requests.RequestException:
                pass
            time.sleep(1 + 2 * attempt)
        raise RuntimeError(f"{sign}: could not read bytes {start}-{start + length - 1}")

    got, offset, long_name = {}, 0, None
    while len(got) < PER_SIGN:
        head = get(offset, 512)
        if head == bytes(512):
            break
        size = int(head[124:136].split(b"\0")[0].strip() or b"0", 8)
        kind = head[156:157]
        data_at = offset + 512
        offset = data_at + -(-size // 512) * 512
        if kind == b"L":
            long_name = get(data_at, size).split(b"\0")[0].decode()
            continue
        if kind in (b"x", b"g"):
            continue
        name = (long_name or head[:100].split(b"\0")[0].decode()).rsplit("/", 1)[-1]
        long_name = None
        if not name.endswith(".mp4") or f"-{sign}-" not in name:
            continue
        signer = name.split(f"-{sign}-")[0]
        if signer in got:
            continue
        (dest / name).write_bytes(get(data_at, size))
        got[signer] = name
    return list(got.values())


def fetch():
    ids, _ = vocabulary()
    CLIPS.mkdir(parents=True, exist_ok=True)
    manifest_path = CLIPS / "manifest.json"
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}
    from concurrent.futures import ThreadPoolExecutor
    todo = [s for s in ids if len(manifest.get(s, [])) < PER_SIGN]

    def job(sign):
        return sign, walk_and_fetch(sign, CLIPS)
    with ThreadPoolExecutor(8) as pool:
        for sign, names in pool.map(job, todo):
            manifest[sign] = names
            print(f"{sign}: {names}", flush=True)
            manifest_path.write_text(json.dumps(manifest, indent=1))
    print(f"{sum(len(v) for v in manifest.values())} clips")


def clips():
    manifest = json.loads((CLIPS / "manifest.json").read_text())
    return [(sign, name) for sign, names in manifest.items() for name in names]


# ---------------------------------------------------------------- local (deployed pipeline)

def local():
    import tensorflow as tf
    from extract_popsign import extract_video
    from preprocess import preprocess_video
    ids, _ = vocabulary()
    model = tf.keras.models.load_model(MODEL_DIR / "artifacts" / "models" / "transformer_crop.keras")
    model.predict(np.zeros((1, 24, 64), np.float32), verbose=0)  # warm-up
    rows = []
    for sign, name in clips():
        t0 = time.perf_counter()
        out = extract_video(CLIPS / name, max_side=640, frame_step=2)
        t1 = time.perf_counter()
        x = preprocess_video(*out[:2], out[3], out[4]) if out else None
        if x is None:
            rows.append({"sign": sign, "clip": name, "pred": None, "top3": [], "landmark_s": t1 - t0, "model_ms": None, "frames": 0})
            continue
        t2 = time.perf_counter()
        p = model(x[None].astype(np.float32), training=False).numpy()[0]
        t3 = time.perf_counter()
        top = [ids[i] for i in np.argsort(-p)[:3]]
        rows.append({"sign": sign, "clip": name, "pred": top[0], "top3": top, "prob": float(p.max()),
                     "landmark_s": t1 - t0, "model_ms": (t3 - t2) * 1000, "frames": len(out[0])})
        print(f"{sign:10s} -> {top[0]:10s} {p.max():.2f}", flush=True)
    RESULTS.mkdir(parents=True, exist_ok=True)
    (RESULTS / "cloud_eval_local.json").write_text(json.dumps(rows, indent=1))
    acc = np.mean([r["pred"] == r["sign"] for r in rows])
    print(f"local top-1 accuracy {acc:.3f} on {len(rows)} clips")


# ---------------------------------------------------------------- cloud (Gemini, video input)

PROMPT = """You are an expert in American Sign Language (ASL).
The video shows one person performing exactly one isolated ASL sign.
Which sign is it? It is one of these {n} signs:
{labels}
Answer with JSON only: {{"sign": "<one label copied exactly from the list>"}}"""


def cloud(model_name, rpm, workers=4, fps=None):
    import threading
    from concurrent.futures import ThreadPoolExecutor
    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        sys.exit("GEMINI_API_KEY is not set")
    ids, labels = vocabulary()
    by_label = {labels[i].lower(): i for i in ids}
    prompt = PROMPT.format(n=len(ids), labels="\n".join(labels[i] for i in ids))
    RESULTS.mkdir(parents=True, exist_ok=True)
    tag = model_name + (f"@{fps:g}fps" if fps else "")
    out_path = RESULTS / f"cloud_eval_{tag}.json"
    rows = json.loads(out_path.read_text()) if out_path.exists() else []
    done = {r["clip"] for r in rows}
    lock, last_sent = threading.Lock(), [0.0]

    def one(item):
        sign, name = item
        video = {"inline_data": {"mime_type": "video/mp4", "data": base64.b64encode((CLIPS / name).read_bytes()).decode()}}
        if fps:  # default sampling is ~1 frame per second; ask for the same rate the on-device pipeline uses
            video["video_metadata"] = {"fps": fps}
        body = {"contents": [{"parts": [video, {"text": prompt}]}],
                "generationConfig": {"temperature": 0, "responseMimeType": "application/json"}}
        for attempt in range(10):
            with lock:  # pace request starts to stay under the free-tier requests-per-minute limit
                wait = last_sent[0] + 60.0 / rpm - time.time()
                if wait > 0:
                    time.sleep(wait)
                last_sent[0] = time.time()
            t0 = time.perf_counter()
            try:
                r = requests.post(GEMINI_URL.format(model=model_name), json=body, timeout=300,
                                  headers={"x-goog-api-key": key, "Content-Type": "application/json"})
            except requests.RequestException as ex:
                print(f"  {sign}: {ex}", flush=True); time.sleep(15); continue
            dt = time.perf_counter() - t0
            if r.status_code == 200:
                break
            print(f"  {sign}: HTTP {r.status_code} {r.text[:120]!r}", flush=True)
            if r.status_code in (429, 500, 503, 504):
                time.sleep(15 * (attempt + 1)); continue
            raise SystemExit(r.text[:300])
        else:
            return None
        data = r.json()
        usage = data.get("usageMetadata", {})
        text = "".join(p.get("text", "") for p in data.get("candidates", [{}])[0].get("content", {}).get("parts", []))
        try:
            obj = json.loads(text)
            if isinstance(obj, list):  # some models wrap the object in a list
                obj = obj[0]
            answer = obj["sign"].strip().lower()
            pred = by_label.get(answer)
        except Exception:
            answer, pred = text[:80], None
        row = {"sign": sign, "clip": name, "answer": answer, "pred": pred, "error": None if pred else "unparsable",
               "latency_s": dt, "prompt_tokens": usage.get("promptTokenCount"),
               "output_tokens": usage.get("candidatesTokenCount"), "thinking_tokens": usage.get("thoughtsTokenCount"),
               "prompt_details": usage.get("promptTokensDetails"), "model_version": data.get("modelVersion"),
               "bytes": (CLIPS / name).stat().st_size}
        with lock:
            rows.append(row)
            out_path.write_text(json.dumps(rows, indent=1))
        print(f"{sign:10s} -> {answer!s:14s} {dt:5.1f}s  ({len(rows)} done)", flush=True)
        return row

    todo = [c for c in clips() if c[1] not in done]
    with ThreadPoolExecutor(workers) as pool:
        list(pool.map(one, todo))
    acc = np.mean([r["pred"] == r["sign"] for r in rows])
    print(f"{tag} top-1 accuracy {acc:.3f} on {len(rows)} clips")


# ---------------------------------------------------------------- report

def report(cloud_models, prices):
    local_rows = json.loads((RESULTS / "cloud_eval_local.json").read_text())
    n = len(local_rows)
    lines = []
    def acc(rows):
        return 100 * sum(r["pred"] == r["sign"] for r in rows) / len(rows)
    med = statistics.median
    lm = [r["landmark_s"] / max(r["frames"], 1) * 1000 for r in local_rows if r["frames"]]
    mm = [r["model_ms"] for r in local_rows if r["model_ms"] is not None]
    lines.append(f"| On-device (transformer_crop) | {acc(local_rows):.1f}% | {100*sum(r['sign'] in r['top3'] for r in local_rows)/n:.1f}% | "
                 f"model {med(mm):.1f} ms per sign (Python, CPU); MediaPipe {med(lm):.0f} ms per frame | none |")
    for m in cloud_models:
        rows = json.loads((RESULTS / f"cloud_eval_{m}.json").read_text())
        lat = [r["latency_s"] for r in rows]
        pin, pout = prices.get(m, (None, None))
        cost = ""
        if pin is not None:
            per = [((r["prompt_tokens"] or 0) * pin + ((r["output_tokens"] or 0) + (r["thinking_tokens"] or 0)) * pout) / 1e6 for r in rows]
            cost = f"US${statistics.mean(per):.5f} per sign (US${statistics.mean(per)*1000:.2f} per 1,000)"
        unp = sum(r["pred"] is None for r in rows)
        lines.append(f"| {m} | {acc(rows):.1f}% | n/a | median {med(lat):.1f} s, 90th pct {np.percentile(lat, 90):.1f} s per sign | {cost} | {unp} unparsable |")
    md = "| Model | Top-1 | Top-3 | Delay | Cost |\n|---|---|---|---|---|\n" + "\n".join(lines) + f"\n\n{n} clips, {n // PER_SIGN} signs x {PER_SIGN} unseen test signers.\n"
    (RESULTS / "cloud_comparison.md").write_text(md, encoding="utf-8")
    print(md)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("stage", choices=["fetch", "local", "cloud", "report"])
    ap.add_argument("--model", default="gemini-2.5-flash")
    ap.add_argument("--rpm", type=float, default=8, help="requests per minute (free tier limit)")
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--fps", type=float, default=None, help="video sampling rate sent to the API (default: API default, ~1 fps)")
    ap.add_argument("--models", nargs="*", default=[])
    ap.add_argument("--price", nargs="*", default=[], help="model:in_per_M:out_per_M")
    a = ap.parse_args()
    if a.stage == "fetch":
        fetch()
    elif a.stage == "local":
        local()
    elif a.stage == "cloud":
        cloud(a.model, a.rpm, a.workers, a.fps)
    else:
        report(a.models, {p.split(":")[0]: (float(p.split(":")[1]), float(p.split(":")[2])) for p in a.price})

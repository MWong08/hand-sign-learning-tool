// Curriculum vocabulary (public/vocabulary.json, copied from model/config/vocabulary.json by
// model/src/prepare_app_assets.py, so the app and the model share one source).
import { asset } from "./assets.js";

let cache = null;
let clipCounts = {};

export async function loadVocabulary() {
  if (!cache) {
    cache = await fetch(asset("vocabulary.json")).then((r) => r.json());
    setClipCounts(cache);
  }
  return cache;
}

// Reference clips per sign: the main clip, {sign}.mp4, and clips of the same sign by other
// signers, {sign}-2.mp4, {sign}-3.mp4 (model/src/prepare_app_assets.py; "clips" in the vocabulary).
// Clip 0 is the main one, the clip the lessons start on.
export function setClipCounts(vocab) {
  clipCounts = Object.fromEntries(vocab.units.flatMap((u) => u.signs.map((s) => [s.id, s.clips ?? 1])));
}
export const clipsOf = (signId) => clipCounts[signId] ?? 1;
export const referenceVideo = (signId, clip = 0) => asset(`reference/${signId}${clip > 0 ? `-${clip + 1}` : ""}.mp4`);

// a clip by another signer than the main one (multiple-choice exercises: the learner has to
// recognise the sign, not the clip they copied), or the main clip if there is no other
export function otherSignerClip(signId, rng = Math.random) {
  const n = clipsOf(signId);
  return n > 1 ? 1 + Math.floor(rng() * (n - 1)) : 0;
}

// sign id -> display label, e.g. "thankyou" -> "Thank you"
export function labelOf(vocab, signId) {
  for (const unit of vocab.units) {
    const sign = unit.signs.find((s) => s.id === signId);
    if (sign) return sign.label;
  }
  return signId;
}

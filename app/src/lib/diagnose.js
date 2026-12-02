// Diagnostic feedback (IR FR2): WHICH part of a sign is off and HOW CLOSE the attempt was.
// JavaScript port of model/src/diagnostics.py `diagnose()`; diagnose.test.js checks they agree.
//
// An attempt (24 frames x 64 features, from preprocess.js) is compared with the target sign's
// template, built from the training signers (public/models/templates.json):
//   components: the 5 fingers' hand shape, hand position, and movement
//   deviation:  mean |attempt - template mean| / template std  (z-score; 0 = typical signer)
//   flagged:    deviation above the 95th percentile of real signers (calibrated on validation)
// and each flagged component gets a direction ("straighten", "higher", "bigger", ...).

import { asset } from "./assets.js";

export const FINGERS = ["thumb", "index", "middle", "ring", "pinky"];
export const COMPONENTS = [...FINGERS, "position", "movement"];
const LOCATION = [60, 61]; // wrist - shoulder midpoint (y grows downwards)
const TO_FACE = [62, 63];  // wrist - nose
const CLOSENESS_ZERO_AT = 1.25;
const CONTRAST_MIN_GAP = 0.1; // contrast(): ignore parts that fit both signs about equally
const EPS = 1e-3;

const range = (start, n) => Array.from({ length: n }, (_, i) => start + i);
const FINGER_COLS = Object.fromEntries(FINGERS.map((f, i) => [f, range(i * 12, 12)]));
const TIP_COLS = Object.fromEntries(FINGERS.map((f, i) => [f, range(i * 12 + 9, 3)]));

const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;
const norm = (values) => Math.hypot(...values);

let cache = null;
export async function loadTemplates() {
  if (!cache) cache = await fetch(asset("models/templates.json")).then((r) => r.json());
  return cache;
}

// ---------------------------------------------------------------- measures

function movementPath(x) {
  const avg = LOCATION.map((c) => mean(x.map((row) => row[c])));
  return x.map((row) => LOCATION.map((c, k) => row[c] - avg[k]));
}

function measures(x) {
  const m = {};
  for (const f of FINGERS) m[`ext_${f}`] = mean(x.map((row) => norm(TIP_COLS[f].map((c) => row[c]))));
  m.height = mean(x.map((row) => row[LOCATION[1]]));
  m.face_dist = mean(x.map((row) => norm(TO_FACE.map((c) => row[c]))));
  m.path_len = 0;
  for (let i = 1; i < x.length; i++) m.path_len += norm(LOCATION.map((c) => x[i][c] - x[i - 1][c]));
  return m;
}

function deviations(x, t) {
  // mean z-score over every frame and every listed column
  const z = (cols) => mean(x.flatMap((row, i) => cols.map((c) => Math.abs(row[c] - t.mean[i][c]) / (t.std[i][c] + EPS))));
  const dev = {};
  for (const f of FINGERS) dev[f] = z(FINGER_COLS[f]);
  dev.position = z([...LOCATION, ...TO_FACE]);
  const path = movementPath(x);
  dev.movement = mean(path.flatMap((p, i) => p.map((v, k) => Math.abs(v - t.path_mean[i][k]) / (t.path_std[i][k] + EPS))));
  return dev;
}

function closeness(dev, t) {
  const overall = mean(COMPONENTS.map((c) => dev[c]));
  const score = 100 * (1 - (overall - t.overall_p50) / (CLOSENESS_ZERO_AT * t.overall_p95 - t.overall_p50));
  return Math.min(100, Math.max(0, score));
}

// ---------------------------------------------------------------- diagnosis

// which way to change component c of an attempt (measures m) to move towards template t
function hintFor(c, m, t) {
  const tm = t.measures;
  if (FINGERS.includes(c)) return m[`ext_${c}`] < tm[`ext_${c}`].mean ? "straighten" : "bend";
  if (c === "position") {
    const dh = m.height - tm.height.mean;
    const df = m.face_dist - tm.face_dist.mean;
    // report whichever is further off, in units of its own spread across signers
    if (Math.abs(dh) / tm.height.std >= Math.abs(df) / tm.face_dist.std) return dh > 0 ? "higher" : "lower";
    return df > 0 ? "closer_to_face" : "further_from_face";
  }
  return m.path_len < tm.path_len.mean ? "bigger" : "smaller";
}

// x: SEQ_LEN x 64 features; t: the target sign's template
// returns { closeness: 0-100, issues: [{ component, hint, severity }] } (worst issue first)
export function diagnose(x, t) {
  const dev = deviations(x, t);
  const m = measures(x);
  const issues = [];
  for (const c of COMPONENTS) {
    if (dev[c] <= t.thresholds[c]) continue;
    issues.push({ component: c, hint: hintFor(c, m, t), severity: Math.round((dev[c] / t.thresholds[c]) * 1000) / 1000 });
  }
  issues.sort((a, b) => b.severity - a.severity);
  return { closeness: Math.round(closeness(dev, t) * 10) / 10, issues };
}

// WHEN in the sign each part is off: for each of the 24 time steps, each part's deviation divided
// by its flag threshold (so the average over the steps is the issue's severity; ~1 = the limit
// for real signers). Used for the timing of each fix and the timeline strip.
// returns [{ thumb, index, middle, ring, pinky, position, movement }] x SEQ_LEN
export function timeline(x, t) {
  const z = (i, cols) => mean(cols.map((c) => Math.abs(x[i][c] - t.mean[i][c]) / (t.std[i][c] + EPS)));
  const path = movementPath(x);
  return x.map((_, i) => {
    const step = {};
    for (const f of FINGERS) step[f] = z(i, FINGER_COLS[f]) / t.thresholds[f];
    step.position = z(i, [...LOCATION, ...TO_FACE]) / t.thresholds.position;
    step.movement = mean(path[i].map((v, k) => Math.abs(v - t.path_mean[i][k]) / (t.path_std[i][k] + EPS))) / t.thresholds.movement;
    return step;
  });
}

// Colour bands for one time step of the timeline strip, from its worst part (model/src/eval_timeline.py):
// amber / red at the 90th / 99th percentile of real signers' steps (validation). On the test
// signers: genuine signs 86.5% green, 11.2% amber, 2.3% red; wrong signs 55.5 / 36.0 / 8.5%.
export const STEP_AMBER = 1.38;
export const STEP_RED = 2.26;
export function worstPart(step) {
  return COMPONENTS.reduce((a, c) => (step[c] > step[a] ? c : a), COMPONENTS[0]);
}
export function stepLevel(step) {
  const v = step[worstPart(step)];
  return v >= STEP_RED ? "red" : v >= STEP_AMBER ? "amber" : "green";
}

// "start" | "middle" | "end" | "throughout": the third of the sign where a part is furthest off,
// or "throughout" when no third stands out (the worst third is under WHEN_RATIO x the best one)
export const WHEN_RATIO = 1.25;
export function whenOff(steps, component) {
  const n = steps.length;
  const thirds = [0, 1, 2].map((k) => mean(steps.slice(Math.floor((k * n) / 3), Math.floor(((k + 1) * n) / 3)).map((s) => s[component])));
  const worst = thirds.indexOf(Math.max(...thirds));
  if (thirds[worst] < WHEN_RATIO * Math.min(...thirds)) return "throughout";
  return ["start", "middle", "end"][worst];
}

// When an attempt at the target was read as a look-alike sign: the part of the attempt that fits
// the look-alike better than the target, and which way to change it.
// Each deviation is divided by its component's flag threshold, so parts and signs share one scale;
// gap = target - look-alike, and the part with the largest gap is "what made it look like the other
// sign". null when no part fits the other sign better by at least CONTRAST_MIN_GAP.
// returns { component, hint, gap } or null
export function contrast(x, target, look) {
  const dt = deviations(x, target);
  const dl = deviations(x, look);
  let best = null;
  for (const c of COMPONENTS) {
    const gap = dt[c] / target.thresholds[c] - dl[c] / look.thresholds[c];
    if (!best || gap > best.gap) best = { component: c, gap };
  }
  if (best.gap < CONTRAST_MIN_GAP) return null;
  return { component: best.component, hint: hintFor(best.component, measures(x), target), gap: Math.round(best.gap * 1000) / 1000 };
}

// ---------------------------------------------------------------- learner-facing wording

const FINGER_NAME = { thumb: "thumb", index: "index finger", middle: "middle finger", ring: "ring finger", pinky: "little finger" };

const PART_NAME = { ...FINGER_NAME, position: "where your hand was", movement: "the movement" };

// "mostly your index finger" / "mostly where your hand was"
export function describePart(component) {
  return FINGERS.includes(component) ? `your ${PART_NAME[component]}` : PART_NAME[component];
}

// the things to fix for one analysed attempt, most useful first: the part that made it look like
// another sign (contrast), then the flagged parts, without repeating a part
export function fixesFor(result, limit) {
  const list = result.contrast ? [result.contrast] : [];
  for (const issue of result.issues ?? []) {
    if (!list.some((i) => i.component === issue.component)) list.push(issue);
  }
  return list.slice(0, limit);
}

// "at the start of the sign", ... (whenOff)
export const WHEN_TEXT = { start: "at the start", middle: "in the middle", end: "at the end", throughout: "throughout the sign" };

// The look-alike message. "Looked more like X" alone was ambiguous next to a high closeness score:
// closeness says how typical the hand shape, position and movement were, while the verdict says
// which sign the model read. So: "close" = the model was torn between the two signs; "incorrect" =
// it read the other sign, and when closeness is still high we say the sign was close overall.
export const HIGH_CLOSENESS = 70;
export function lookAlikeMessage(result, labelOf) {
  if (!result.lookedLike) return null;
  const target = `“${labelOf(result.target)}”`;
  const other = `“${labelOf(result.lookedLike)}”`;
  const part = result.contrast ? describePart(result.contrast.component) : null;
  if (result.verdict === "close") {
    return `The app couldn't decide between ${target} and ${other}.` + (part ? ` ${capitalise(part)} looked more like ${other}.` : "");
  }
  const close = result.closeness >= HIGH_CLOSENESS;
  if (part) {
    return `The app read this as ${other}, mostly because of ${part}.` +
      (close ? ` Your sign was still close to ${target} overall, so a small change should fix it.` : "");
  }
  // no single part to blame: say so, rather than "a small change" with nothing named
  return `The app read this as ${other}.` +
    (close ? ` Your hand shape, position and movement were close to ${target}, but not enough to tell it from ${other}: watch the demo and compare side by side.` : "");
}
const capitalise = (s) => s[0].toUpperCase() + s.slice(1);

// What changed since the previous try at the same sign: closeness change, and which flagged parts
// were fixed, are still off, or are new. null when either try has no diagnosis.
export function compareTries(prev, now) {
  if (!prev || !now || prev.closeness === undefined || now.closeness === undefined) return null;
  const before = new Set((prev.issues ?? []).map((i) => i.component));
  const after = new Set((now.issues ?? []).map((i) => i.component));
  return {
    closenessBefore: Math.round(prev.closeness),
    closenessNow: Math.round(now.closeness),
    change: Math.round(now.closeness) - Math.round(prev.closeness),
    verdictBefore: prev.verdict,
    fixed: [...before].filter((c) => !after.has(c)),
    still: [...after].filter((c) => before.has(c)),
    added: [...after].filter((c) => !before.has(c)),
  };
}

export function describeIssue({ component, hint }) {
  if (FINGERS.includes(component)) {
    return hint === "straighten" ? `Straighten your ${FINGER_NAME[component]} more.` : `Bend your ${FINGER_NAME[component]} more.`;
  }
  return {
    higher: "Sign a little higher.",
    lower: "Sign a little lower.",
    closer_to_face: "Bring your hand closer to your face.",
    further_from_face: "Keep your hand a bit further from your face.",
    bigger: "Make the movement bigger.",
    smaller: "Make the movement smaller.",
  }[hint];
}

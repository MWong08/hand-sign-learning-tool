// Tutorial (offered on the first visit to Home, and always under More > Tutorial). It teaches the
// one habit recognition depends on: raise the hand into the camera's view to sign, and take it
// back OUT of view after every sign. Lowering the hand out of view is how the app knows a sign
// has ended (lib/attempt.js END_GAP), so a learner who keeps the hand up never gets a result.
// Steps: welcome -> camera set-up -> raise the hand -> take it out of view -> one real sign -> done.
// Pure logic (no camera), so it can be unit-tested.
import { END_GAP } from "./attempt.js";

export const STEPS = ["welcome", "setup", "raise", "lower", "sign", "done"];
export const CAMERA_STEPS = ["setup", "raise", "lower", "sign"];

export const RAISE_FRAMES = 8;        // hand in view this many frames in a row (~0.5 s): "hand up" done
export const LOWER_FRAMES = END_GAP;  // hand out of view as long as it takes to end a real attempt
export const LONG_SIGN_FRAMES = 45;   // hand up ~3 s in the practice sign: remind to take it out of view

export const TUTORIAL_SIGN = "hello"; // the practice sign: one hand, easy to copy
export const SEEN_KEY = "tutorialSeen"; // preference (lib/prefs.js): offered once, then only from More

const hasHand = (frame) => frame.hands.some(Boolean);

// Counts how long the hand has been in view (up) and out of view (down), in frames in a row.
// push(frame) -> { up, down, raised, lowered }; reset() when a new step begins.
export function createHandWatcher() {
  let up = 0;
  let down = 0;
  return {
    push(frame) {
      if (hasHand(frame)) {
        up += 1;
        down = 0;
      } else {
        down += 1;
        up = 0;
      }
      return { up, down, raised: up >= RAISE_FRAMES, lowered: down >= LOWER_FRAMES };
    },
    reset() {
      up = 0;
      down = 0;
    },
  };
}

// The step after `step` ("done" stays "done").
export function nextStep(step) {
  const i = STEPS.indexOf(step);
  return STEPS[Math.min(i + 1, STEPS.length - 1)];
}

// How the practice sign went, for the message shown after it:
// "missed" (too short to read), "match" (read as the tutorial sign) or "other".
export function signOutcome(guess, target = TUTORIAL_SIGN) {
  if (!guess) return "missed";
  return guess.sign === target ? "match" : "other";
}

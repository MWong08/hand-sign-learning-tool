import { describe, expect, it } from "vitest";
import { END_GAP } from "./attempt.js";
import { createHandWatcher, LOWER_FRAMES, nextStep, RAISE_FRAMES, signOutcome, STEPS } from "./tutorial.js";

const hand = Array.from({ length: 21 }, () => [0.5, 0.5, 0]);
const up = { hands: [null, hand], pose: null };
const down = { hands: [null, null], pose: null };
const feed = (watcher, frame, n) => {
  let s;
  for (let i = 0; i < n; i++) s = watcher.push(frame);
  return s;
};

describe("tutorial hand watcher", () => {
  it("counts the hand as raised only after RAISE_FRAMES frames in view in a row", () => {
    const w = createHandWatcher();
    expect(feed(w, up, RAISE_FRAMES - 1).raised).toBe(false);
    expect(w.push(up).raised).toBe(true);
  });

  it("a flicker out of view starts the count again", () => {
    const w = createHandWatcher();
    feed(w, up, RAISE_FRAMES - 1);
    w.push(down);
    expect(feed(w, up, RAISE_FRAMES - 1).raised).toBe(false);
  });

  it("needs the hand out of view as long as a real attempt does to count it as lowered", () => {
    expect(LOWER_FRAMES).toBe(END_GAP);
    const w = createHandWatcher();
    feed(w, up, 10);
    expect(feed(w, down, LOWER_FRAMES - 1).lowered).toBe(false);
    expect(w.push(down).lowered).toBe(true);
  });

  it("reset() clears both counts", () => {
    const w = createHandWatcher();
    feed(w, down, 20);
    w.reset();
    expect(w.push(down)).toEqual({ up: 0, down: 1, raised: false, lowered: false });
  });
});

describe("tutorial steps", () => {
  it("go welcome, set-up, raise, lower, sign, done, and stay on done", () => {
    expect(STEPS.slice(1).every((s, i) => nextStep(STEPS[i]) === s)).toBe(true);
    expect(nextStep("done")).toBe("done");
  });

  it("describe the practice sign's result", () => {
    expect(signOutcome(null)).toBe("missed");
    expect(signOutcome({ sign: "hello", prob: 0.9 })).toBe("match");
    expect(signOutcome({ sign: "bye", prob: 0.6 })).toBe("other");
  });
});

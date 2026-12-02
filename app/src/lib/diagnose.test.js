// Parity test: diagnose.js must give the same diagnosis as model/src/diagnostics.py.
// Fixture (real test-set samples, half judged against their own sign and half against another
// sign) and templates come from `python src/diagnostics.py`.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import cases from "./__fixtures__/diagnostics.json";
import contrastCases from "./__fixtures__/contrast.json";
import { COMPONENTS, compareTries, contrast, describeIssue, describePart, diagnose, fixesFor, lookAlikeMessage, stepLevel, STEP_AMBER, STEP_RED,
  timeline, whenOff, worstPart } from "./diagnose.js";

const templates = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../public/models/templates.json"), "utf8"));

describe("diagnose matches Python", () => {
  it.each(cases.map((c, i) => [i, c.target, c]))("case %i (target %s)", (_i, _target, c) => {
    const actual = diagnose(c.x, templates[c.target]);
    expect(Math.abs(actual.closeness - c.expected.closeness)).toBeLessThanOrEqual(0.1);
    expect(actual.issues.map((i) => [i.component, i.hint])).toEqual(c.expected.issues.map((i) => [i.component, i.hint]));
    actual.issues.forEach((issue, k) => expect(Math.abs(issue.severity - c.expected.issues[k].severity)).toBeLessThan(1e-2));
  });

  it("has learner-facing wording for every possible hint", () => {
    const hints = [["index", "straighten"], ["thumb", "bend"], ["position", "higher"], ["position", "lower"],
      ["position", "closer_to_face"], ["position", "further_from_face"], ["movement", "bigger"], ["movement", "smaller"]];
    hints.forEach(([component, hint]) => expect(describeIssue({ component, hint })).toMatch(/\.$/));
  });
});

// Fixture from `python src/eval_target_verdict.py`: test-set clips judged against the model's 2nd
// guess as the target, with its 1st guess as the look-alike.
describe("contrast matches Python", () => {
  it.each(contrastCases.map((c, i) => [i, c.target, c.look, c]))("case %i (%s read as %s)", (_i, _t, _l, c) => {
    const actual = contrast(c.x, templates[c.target], templates[c.look]);
    if (c.expected === null) return expect(actual).toBeNull();
    expect(actual.component).toBe(c.expected.component);
    expect(actual.hint).toBe(c.expected.hint);
    expect(Math.abs(actual.gap - c.expected.gap)).toBeLessThan(1e-2);
  });

  it("has a name for every part", () => {
    ["thumb", "index", "middle", "ring", "pinky", "position", "movement"].forEach((c) => expect(describePart(c)).toBeTruthy());
  });
});

describe("fixesFor", () => {
  const contrastFix = { component: "index", hint: "straighten", gap: 0.8 };
  const issues = [{ component: "index", hint: "straighten", severity: 2 }, { component: "movement", hint: "bigger", severity: 1.5 }];

  it("puts the look-alike part first and does not repeat a part", () => {
    expect(fixesFor({ contrast: contrastFix, issues }, 2).map((i) => i.component)).toEqual(["index", "movement"]);
  });

  it("falls back to the flagged parts, and copes with neither", () => {
    expect(fixesFor({ contrast: null, issues }, 1)).toEqual([issues[0]]);
    expect(fixesFor({}, 2)).toEqual([]);
  });
});

describe("timeline: when in the sign a part is off", () => {
  it("averages over the steps to each flagged part's severity (same scale as diagnose)", () => {
    for (const c of cases) {
      const steps = timeline(c.x, templates[c.target]);
      expect(steps).toHaveLength(c.x.length);
      for (const issue of diagnose(c.x, templates[c.target]).issues) {
        const avg = steps.reduce((a, s) => a + s[issue.component], 0) / steps.length;
        expect(avg).toBeCloseTo(issue.severity, 2);
      }
    }
  });

  it("names the third of the sign where a part is furthest off, or 'throughout'", () => {
    const flat = (v) => Object.fromEntries(COMPONENTS.map((c) => [c, v]));
    const make = (values) => values.map((v) => ({ ...flat(0.5), index: v }));
    const third = (a, b, c) => [...Array(8).fill(a), ...Array(8).fill(b), ...Array(8).fill(c)];
    expect(whenOff(make(third(3, 1, 1)), "index")).toBe("start");
    expect(whenOff(make(third(1, 3, 1)), "index")).toBe("middle");
    expect(whenOff(make(third(1, 1, 3)), "index")).toBe("end");
    expect(whenOff(make(third(2, 2.2, 2.1)), "index")).toBe("throughout");
  });

  it("colours a step by its worst part", () => {
    const step = { thumb: 0.2, index: 0.3, middle: 0.1, ring: 0.1, pinky: 0.1, position: 0.4, movement: 0.2 };
    expect(worstPart(step)).toBe("position");
    expect(stepLevel(step)).toBe("green");
    expect(stepLevel({ ...step, ring: STEP_AMBER })).toBe("amber");
    expect(stepLevel({ ...step, ring: STEP_RED + 1 })).toBe("red");
  });
});

describe("look-alike wording", () => {
  const label = (id) => id.toUpperCase();
  const contrastFix = { component: "index", hint: "straighten", gap: 0.5 };

  it("says the app was torn between the signs for a 'close' verdict", () => {
    const msg = lookAlikeMessage({ verdict: "close", target: "dad", lookedLike: "grandpa", contrast: contrastFix, closeness: 90 }, label);
    expect(msg).toBe("The app couldn't decide between “DAD” and “GRANDPA”. Your index finger looked more like “GRANDPA”.");
  });

  it("says what it was read as, and that a high-closeness sign was still close overall", () => {
    expect(lookAlikeMessage({ verdict: "incorrect", target: "red", lookedLike: "thirsty", contrast: null, closeness: 40 }, label))
      .toBe("The app read this as “THIRSTY”.");
    expect(lookAlikeMessage({ verdict: "incorrect", target: "red", lookedLike: "thirsty", contrast: contrastFix, closeness: 85 }, label))
      .toMatch(/mostly because of your index finger\. Your sign was still close to “RED” overall/);
    expect(lookAlikeMessage({ verdict: "incorrect", target: "hello", lookedLike: "bye", contrast: null, closeness: 82 }, label))
      .toMatch(/close to “HELLO”, but not enough to tell it from “BYE”: watch the demo/);
    expect(lookAlikeMessage({ verdict: "correct", target: "red", lookedLike: null }, label)).toBeNull();
  });
});

describe("compared with the last try", () => {
  it("gives the closeness change and the parts fixed, still off and new", () => {
    const prev = { verdict: "close", closeness: 61.6, issues: [{ component: "index" }, { component: "movement" }] };
    const now = { verdict: "correct", closeness: 80.2, issues: [{ component: "movement" }, { component: "thumb" }] };
    expect(compareTries(prev, now)).toEqual({ closenessBefore: 62, closenessNow: 80, change: 18, verdictBefore: "close",
      fixed: ["index"], still: ["movement"], added: ["thumb"] });
    expect(compareTries(null, now)).toBeNull();
    expect(compareTries({ verdict: "unclear" }, now)).toBeNull();
  });
});

import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { clipsOf, otherSignerClip, referenceVideo, setClipCounts } from "./vocabulary.js";

const vocab = { units: [{ signs: [{ id: "hello", clips: 3 }, { id: "bye" }] }] };

describe("reference clips by several signers", () => {
  setClipCounts(vocab);

  it("counts each sign's clips (1 when the vocabulary doesn't say)", () => {
    expect(clipsOf("hello")).toBe(3);
    expect(clipsOf("bye")).toBe(1);
    expect(clipsOf("unknown")).toBe(1);
  });

  it("names the main clip {sign}.mp4 and the others {sign}-2.mp4, {sign}-3.mp4", () => {
    expect(referenceVideo("hello")).toMatch(/reference\/hello\.mp4$/);
    expect(referenceVideo("hello", 1)).toMatch(/reference\/hello-2\.mp4$/);
    expect(referenceVideo("hello", 2)).toMatch(/reference\/hello-3\.mp4$/);
  });

  it("picks another signer than the main clip for multiple choice, when there is one", () => {
    expect(otherSignerClip("hello", () => 0)).toBe(1);
    expect(otherSignerClip("hello", () => 0.99)).toBe(2);
    expect(otherSignerClip("bye", () => 0.5)).toBe(0);
  });
});

describe("the app's reference clips (public/reference)", () => {
  const dir = new URL("../../public/reference/", import.meta.url);
  const app = JSON.parse(fs.readFileSync(new URL("../../public/vocabulary.json", import.meta.url), "utf-8"));
  const sources = JSON.parse(fs.readFileSync(new URL("sources.json", dir), "utf-8"));
  const signs = app.units.flatMap((u) => u.signs);

  it("has a file for every clip the vocabulary lists, and a credited source for each", () => {
    for (const s of signs) {
      for (let k = 0; k < (s.clips ?? 1); k++) {
        const file = k === 0 ? `${s.id}.mp4` : `${s.id}-${k + 1}.mp4`;
        expect(fs.existsSync(new URL(file, dir)), file).toBe(true);
      }
      expect(1 + (sources.more?.[s.id]?.length ?? 0)).toBe(s.clips ?? 1);
    }
  });

  it("shows each sign's clips by different signers", () => {
    for (const s of signs) {
      const clips = [sources.clips[s.id], ...(sources.more?.[s.id] ?? [])];
      expect(new Set(clips.map((c) => c.split("-")[0])).size, s.id).toBe(clips.length);
    }
  });
});

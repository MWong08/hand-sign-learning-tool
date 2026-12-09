// End-to-end check of the tutorial (pages/Tutorial.jsx) in a real browser, with Chrome's fake
// camera playing the HELLO reference clip, then 1.5 s with nobody in view (the hand "out of
// view"), on a loop.
//   1. First visit to Home offers the tutorial; Start opens it.
//   2. The camera steps pass on their own: hand up, hand out of view, then one sign, which only
//      gets a result after the hand leaves the picture.
//   3. Finishing it, Home no longer offers it; More links to it.
// Needs the dev server running (npm run dev) and an ffmpeg executable path in FFMPEG.
// SHOTS=<folder> also saves a screenshot of each step.
//
// Run from app/:  FFMPEG=... node scripts/e2e_tutorial.mjs
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import puppeteer from "puppeteer-core";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const APP = "http://localhost:5173/";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-tutorial-"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shots = process.env.SHOTS;

const cam = path.join(tmp, "hello-gap.y4m");
execFileSync(process.env.FFMPEG, ["-y", "-loglevel", "error", "-i", "public/reference/hello.mp4",
  "-f", "lavfi", "-i", "color=black:s=360x480:d=1.5:r=30", "-filter_complex",
  "[0:v]scale=360:480,fps=30,setsar=1[a];[1:v]setsar=1[b];[a][b]concat=n=2:v=1,loop=6:size=200[v]",
  "-map", "[v]", "-pix_fmt", "yuv420p", cam]);

let failures = 0;
const check = (ok, label) => { console.log(`${ok ? "PASS" : "FAIL"}  ${label}`); if (!ok) failures++; };

const browser = await puppeteer.launch({ executablePath: CHROME, headless: "new",
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-video-capture=${cam}`] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 860 });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const shot = async (name) => shots && page.screenshot({ path: path.join(shots, `tutorial-${name}.png`) });
const text = () => page.$eval(".tutorial", (e) => e.textContent).catch(() => "");
const waitFor = async (pred, ms) => {
  for (let t = 0; t < ms; t += 250) {
    if (await pred()) return true;
    await sleep(250);
  }
  return false;
};

// 1. first visit
await page.goto(APP, { waitUntil: "load" });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: "load" });
check(await waitFor(() => page.$(".tutorial-offer"), 5000), "first visit to Home offers the tutorial");
await shot("1-offer");
await page.click(".tutorial-offer a.button.primary");
check(await waitFor(async () => (await text()).includes("How to sign to Finger Go"), 3000), "Start opens the tutorial's welcome step");
await shot("2-welcome");

// 2. camera steps
await page.click(".tut-card .button.primary");
// Next once the set-up check is happy; the looped clip has empty frames, so "Continue anyway" is
// also accepted after 15 s
const clickIn = (sel) => page.evaluate((q) => { const b = document.querySelector(q); if (b) b.click(); return Boolean(b); }, sel);
let setupDone = await waitFor(() => clickIn(".tut-card .button.primary:not([disabled])"), 15000);
if (!setupDone) {
  await shot("3-setup");
  setupDone = await clickIn(".tut-card .tut-actions .link");
}
check(setupDone, "camera set-up step can be passed");
check(await waitFor(async () => (await text()).includes("Put your hand up to the camera"), 3000), "hand-up step shown");
await shot("4-raise");
check(await waitFor(async () => (await text()).includes("take your hand out of view"), 20000), "hand-up step passes when a hand is seen");
await shot("5-lower");
check(await waitFor(async () => (await text()).includes("Try a real sign"), 20000), "out-of-view step passes when the hand leaves the picture");
await shot("6-sign");
check(await waitFor(() => page.$(".tut-result"), 40000), "the practice sign gets a result after the hand leaves the picture");
console.log("      result:", await page.$eval(".tut-result p", (e) => e.textContent).catch(() => "-"));
await shot("7-result");
if (!(await clickIn(".tut-result .button.primary"))) await clickIn(".lesson-top .skip");
check(await waitFor(async () => (await text()).includes("You're ready"), 3000), "done step shown");
await shot("8-done");

// 3. afterwards
await page.goto(APP + "#/", { waitUntil: "load" });
await sleep(1500);
check(!(await page.$(".tutorial-offer")), "Home doesn't offer the tutorial again");
await page.goto(APP + "#/settings", { waitUntil: "load" });
await sleep(800);
check(Boolean(await page.$('a[href="#/tutorial"]')), "More links to the tutorial");
check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join("; ")}` : ""}`);

await browser.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(failures ? `${failures} check(s) failed` : "all checks passed");
process.exit(failures ? 1 : 0);

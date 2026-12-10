// End-to-end check of the extra reference clips (several signers per sign) in a real browser:
//   1. The practice screen's sign video offers "👤 Another signer n/N" when the sign has more than one clip.
//   2. Pressing it switches to {sign}-2.mp4, then -3.mp4, then back; each clip actually loads.
//   3. A sign with a single clip (grandma) shows no such button.
// Needs the dev server running (npm run dev). SHOTS=<folder> saves screenshots.
//
// Run from app/:  node scripts/e2e_signers.mjs
import path from "node:path";
import puppeteer from "puppeteer-core";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const APP = "http://localhost:5173/";
const shots = process.env.SHOTS;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
const check = (ok, label) => { console.log(`${ok ? "PASS" : "FAIL"}  ${label}`); if (!ok) failures++; };

const browser = await puppeteer.launch({ executablePath: CHROME, headless: "new",
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 860 });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const loaded = new Set();
page.on("response", (r) => { const m = r.url().match(/reference\/([\w-]+\.mp4)/); if (m && r.status() < 400) loaded.add(m[1]); });

await page.goto(APP);
await page.evaluate(() => localStorage.setItem("tutorialSeen", "true"));

// the video of the sign being taught, and its "Another signer" button
const state = () => page.evaluate(() => {
  const v = document.querySelector("video:not(.camera video)");
  const b = [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Another signer"));
  return { src: v?.getAttribute("src") ?? "", button: b?.textContent.trim() ?? null, ready: v?.readyState ?? 0 };
});
const press = () => page.evaluate(() =>
  [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Another signer")).click());

await page.goto(`${APP}#/practice/0/0`);
await page.waitForSelector("video", { timeout: 15000 });
await sleep(1500);
let s = await state();
check(s.src.endsWith("reference/hello.mp4"), `hello starts on the main clip (${s.src})`);
check(s.button?.includes("1/3"), `"Another signer 1/3" shown (${s.button})`);
if (shots) await page.screenshot({ path: path.join(shots, "signers-1.png") });

for (const [n, file] of [[2, "hello-2.mp4"], [3, "hello-3.mp4"], [1, "hello.mp4"]]) {
  await press();
  await sleep(1500);
  s = await state();
  check(s.src.endsWith(file) && s.button?.includes(`${n}/3`) && s.ready >= 2, `press → ${file}, ${n}/3, loaded (readyState ${s.ready})`);
  if (shots && n === 2) await page.screenshot({ path: path.join(shots, "signers-2.png") });
}
check(loaded.has("hello-2.mp4") && loaded.has("hello-3.mp4"), "both extra clips were served");

await page.goto(`${APP}#/practice/1/2`);
await sleep(2000);
s = await state();
check(s.src.includes("grandma") && s.button === null, `grandma (one clip) has no "Another signer" (${s.src})`);

check(errors.length === 0, `no page errors ${errors.join(" | ")}`);
await browser.close();
console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);

/**
 * Renders media-src/home-demo/scene.html into img/demo/ (MP4 + WebM + poster).
 * Usage (from repo root): node media-src/home-demo/render.cjs
 * Needs Playwright with Chromium and ffmpeg on PATH. Deterministic: every frame
 * is a pure function of time, so output is reproducible and smooth at 30 fps.
 */
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const root = path.resolve(__dirname, "..", "..");
const out = path.join(root, "img", "demo");
const FPS = 30;
const POSTER_T = Number(process.env.POSTER_T || 9.6);

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const frames = fs.mkdtempSync(path.join(os.tmpdir(), "ip-demo-"));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
  await page.goto("file://" + path.join(__dirname, "scene.html"));
  await page.evaluate(() => document.fonts.ready);
  const total = await page.evaluate(() => window.TOTAL);
  const count = Math.round(total * FPS);
  for (let i = 0; i < count; i++) {
    await page.evaluate((t) => window.render(t), i / FPS);
    await page.screenshot({ path: path.join(frames, `f${String(i).padStart(5, "0")}.png`) });
  }
  await page.evaluate((t) => window.render(t), POSTER_T);
  await page.screenshot({ path: path.join(out, "home-demo-poster.jpg"), type: "jpeg", quality: 86 });
  await browser.close();

  const input = ["-y", "-framerate", String(FPS), "-i", path.join(frames, "f%05d.png")];
  execFileSync("ffmpeg", [...input, "-c:v", "libx264", "-preset", "slow", "-crf", "24", "-pix_fmt", "yuv420p",
    "-movflags", "+faststart", "-an", path.join(out, "home-demo.mp4")], { stdio: "inherit" });
  execFileSync("ffmpeg", [...input, "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "36", "-row-mt", "1",
    "-pix_fmt", "yuv420p", "-an", path.join(out, "home-demo.webm")], { stdio: "inherit" });
  fs.rmSync(frames, { recursive: true, force: true });
  console.log("Wrote", out);
})();

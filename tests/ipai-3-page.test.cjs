const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "ipai-3.html"), "utf8");
const nav = fs.readFileSync(path.join(root, "components/ip-navbar.js"), "utf8");
const sitemap = fs.readFileSync(path.join(root, "sitemap.xml"), "utf8");
const js = fs.readFileSync(path.join(root, "scripts/ipai-3.js"), "utf8");
const css = fs.readFileSync(path.join(root, "styles/ipai-3.css"), "utf8");

test("IPAI-3 has a discoverable standalone page", () => {
  assert.match(nav, /\/ipai-3\.html/);
  assert.match(sitemap, /https:\/\/inferenceport\.ai\/ipai-3\.html/);
  assert.match(html, /<link rel="canonical" href="https:\/\/inferenceport\.ai\/ipai-3\.html">/);
  assert.match(html, /<ip-navbar active="ipai-3">/);
  assert.match(html, /<ip-footer><\/ip-footer>/);
});

test("Benchmark claims preserve sample sizes and avoid a false 96% claim", () => {
  assert.match(html, /94\.03%/);
  assert.match(html, /HumanEval sample<\/th><td>20\/20/);
  assert.match(html, /original automated grading 18\/20/);
  assert.match(html, /63 of 67 attempted/);
  assert.match(html, /10 unattempted/);
  assert.match(html, /not full benchmark suites/);
  assert.match(html, /Different samples, compute budgets and evaluation environments/);
  for (const name of ["GPT-6.2 Astra", "GPT-6.2 Sol", "Claude Sonnet 5.5", "Claude Opus 5.5"]) {
    assert.ok(html.includes(name));
  }
  assert.match(html, /https:\/\/ai\.info\/tracker\/benchmarks\/gpqa-diamond/);
  assert.doesNotMatch(html, /github\.com\/sharktide\/InferencePort-Lightning|backend cost|max internal calls/i);
});

test("Helix page includes interactive but clearly illustrative scenarios", () => {
  assert.match(html, /Simulated examples · no live inference/);
  for (const key of ["simple", "reasoning", "complex"]) {
    assert.match(html, new RegExp('data-ipai-scenario="' + key + '"'));
    assert.match(js, new RegExp(key + ': \\{'));
  }
  assert.match(js, /aria-pressed/);
  assert.match(js, /replaceChildren/);
  assert.match(html, /id="ipai-copy"/);
});

test("Variant names are supported and page adapts to reduced screen widths", () => {
  for (const variant of ["Flash", "Pro", "Max", "Ultra"]) {
    assert.match(html, new RegExp('>' + variant + '<'));
  }
  assert.match(css, /max-width: 640px/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(html, /styles\/shared\.css/);
  assert.match(html, /scripts\/theme\.js/);
});

test("IPAI-3 IDE image is published by both deployment builds", () => {
  const asset = "img/ipai-3-ide.webp";
  assert.ok(fs.existsSync(path.join(root, asset)));
  assert.ok(html.includes('src="/' + asset + '"'));
  const shell = fs.readFileSync(path.join(root, "build.sh"), "utf8");
  const powershell = fs.readFileSync(path.join(root, "build.ps1"), "utf8");
  assert.match(shell, /for d in img\s/);
  assert.match(powershell, /\$dirs = @\("img",/);
});

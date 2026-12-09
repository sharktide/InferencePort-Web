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
  assert.match(html, /94\.03<span>%<\/span>/);
  assert.match(html, /20<span>\/20<\/span>/);
  assert.match(html, /original automated grading 18\/20/);
  assert.match(html, /63 of 67 attempted/);
  assert.match(html, /10 unattempted/);
  assert.match(html, /not full benchmark suites/);
  assert.doesNotMatch(html, /96% GPQA|96\/100/);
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

test("IPAI-3 product screenshot is included in both deployment builds", () => {
  const asset = "screenshots/console/playground-text-1440.png";
  assert.ok(fs.existsSync(path.join(root, asset)));
  assert.ok(html.includes('src="/' + asset + '"'));
  for (const build of ["build.sh", "build.ps1"]) {
    const source = fs.readFileSync(path.join(root, build), "utf8");
    assert.ok(source.includes(asset), build + " must publish the screenshot");
    assert.ok(source.includes("dist/screenshots/console"), build + " must preserve the public path");
  }
});

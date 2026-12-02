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
  assert.match(html, /original parser: 18\/20/);
  assert.match(html, /63 of 67 attempted/);
  assert.match(html, /different model release and cohort/);
  assert.match(html, /not full-benchmark aggregates/);
  assert.match(html, /verification cascade/);
  assert.doesNotMatch(html, /96% GPQA|96\/100/);
  assert.match(html, /2026-10-19\/README\.md/);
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

test("Variant ceilings are supported and page adapts to reduced screen widths", () => {
  for (const [variant, count] of [["Flash", 6], ["Pro", 8], ["Max", 16], ["Ultra", 20]]) {
    assert.match(html, new RegExp('>' + variant + '<'));
    assert.match(html, new RegExp('>' + count + ' <span>max internal calls'));
  }
  assert.match(css, /max-width: 640px/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(html, /styles\/shared\.css/);
  assert.match(html, /scripts\/theme\.js/);
});

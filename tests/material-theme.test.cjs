const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");
const css = read("styles/material.css");

test("every public sitemap page opts into the material theme, after its page styles", () => {
  const pages = [...read("sitemap.xml").matchAll(/<loc>https:\/\/inferenceport\.ai\/([^<]*)<\/loc>/g)]
    .map(([, name]) => name || "index.html");
  assert.equal(pages.length, 14);
  for (const page of pages) {
    const html = read(page);
    assert.match(html, /<body\b[^>]*\bmaterial-site\b/, page);
    assert.match(html, /<link rel="stylesheet" href="\/styles\/material\.css" \/>\s*<\/head>/, page);
    for (const [, asset] of html.matchAll(/src="\/img\/motion\/([^"]+)"/g)) {
      const bytes = fs.readFileSync(path.join(root, "img/motion", asset));
      assert.ok(bytes.length > 0, asset);
      if (asset.endsWith(".webp")) {
        assert.equal(bytes.toString("ascii", 0, 4), "RIFF", asset);
        assert.equal(bytes.toString("ascii", 8, 12), "WEBP", asset);
      }
    }
  }
  assert.match(css, /body\.material-site\s*\{/);
  assert.match(css, /:root\[data-theme="dark"\] body\.material-site\s*\{/);
});

test("homepage left-side signal is decorative, desktop-only, and respects reduced motion", () => {
  assert.match(css, /@media\(min-width:1200px\)\s*\{\s*\.material-home \.lp-hero-copy::before\s*\{[^}]*pointer-events:none/);
  assert.match(css, /@media\(min-width:1200px\) and \(prefers-reduced-motion:no-preference\)\s*\{[\s\S]*animation:material-signal-pass 6s ease-in-out 2 both/);
  assert.equal((css.match(/animation:material-signal-pass/g) || []).length, 1);
});

test("product illustration heroes preserve the functional technical walkthroughs", () => {
  const spark = read("sparkboxes.html");
  assert.match(spark, /class="material-plate"><img src="\/img\/motion\/sparkboxes\.webp"/);
  const lifecycle = spark.slice(spark.indexOf('id="lifecycle"'));
  assert.match(lifecycle, /class="material-spark-demo"[^]*?class="spark-machine"[^]*?id="spark-running"[^]*?id="spark-sleeping"/);
  const ipai = read("ipai-3.html");
  assert.match(ipai, /class="material-plate"><img src="\/img\/motion\/ipai-3\.webp"/);
  const architecture = ipai.slice(ipai.indexOf('id="architecture"'));
  assert.match(architecture, /class="material-helix-workbench"[^]*?class="ipai-system"[^]*?data-ipai-scenario="reasoning"/);
  assert.match(read("platform.html"), /src="\/img\/motion\/platform\.webp"/);
  assert.match(read("install.html"), /class="material-app-plate"><img src="img\/examples\/cucumber\.png"/);
});

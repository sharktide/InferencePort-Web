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
  assert.equal(pages.length, 15);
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

test("homepage electrical field is decorative, desktop-only and does not cover the copy", () => {
  const homepage = read("index.html");
  assert.match(homepage, /<canvas class="material-storm" aria-hidden="true"><\/canvas>/);
  assert.match(homepage, /class="material-storm-control" aria-label="Pause electrical field animation" hidden/);
  assert.match(css, /@media\(min-width:1440px\)\s*\{\s*\.material-home \.lp-hero \.material-storm\s*\{[^}]*pointer-events:none/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)/);
  assert.match(homepage, /scripts\/material-storm\.js/);
});

test("material footer host and inner container use the same theme, including every text level and logo", () => {
  assert.match(css, /\.material-site ip-footer \{background:var\(--bg-alt\);color:var\(--text-body\)/);
  assert.match(css, /\.material-site \.ipf \{background:transparent;color:var\(--text-body\)/);
  assert.match(css, /\.material-site \.ipf-brand \{color:var\(--ink\)/);
  assert.match(css, /\.material-site \.ipf a \{color:var\(--text-body\)/);
  assert.match(css, /\.material-site \.ipf-startup-list > a:first-child img \{filter:none;mix-blend-mode:multiply/);
  assert.match(css, /:root\[data-theme="dark"\] \.material-site \.ipf-startup-list > a:first-child img \{filter:invert\(1\)/);
});

test("agent surface overrides the legacy important dark background along with its foreground", () => {
  assert.match(css, /\.material-home \.lp #agents > \.lp-proof-copy \{background:var\(--surface\)!important;color:var\(--text-body\)!important/);
  assert.match(css, /#agents > \.lp-proof-copy h3 \{color:var\(--ink\)!important/);
  const agent = read("index.html").split('id="agents" aria-labelledby')[1].split('</article>')[0];
  assert.doesNotMatch(agent, /lp-feature-points--inverse/);
  // The surface, text, muted label, and accent must have WCAG AA text contrast in both themes.
  const luminance = hex => {
    const rgb = hex.match(/[0-9a-f]{2}/gi).map(x => parseInt(x, 16) / 255)
      .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
    return .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
  };
  const contrast = (a,b) => (Math.max(luminance(a),luminance(b)) + .05) /
    (Math.min(luminance(a),luminance(b)) + .05);
  for (const selector of [/body\.material-site \{([^}]+)\}/, /:root\[data-theme="dark"\] body\.material-site \{([^}]+)\}/]) {
    const vars = Object.fromEntries([...css.match(selector)[1].matchAll(/--([a-z-]+):#([0-9a-f]{3}|[0-9a-f]{6});/g)].map(([,name,value]) => [name,value.length === 3 ? value.split("").map(c => c+c).join("") : value]));
    for (const background of ["surface","bg-alt"]) {
      for (const text of ["ink","text-body","text-muted","material-accent"]) {
        assert.ok(contrast(vars[background],vars[text]) >= 4.5, `${background}/${text}`);
      }
    }
  }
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


test("public navigation groups products by purpose and uses the same deployment label", () => {
  const nav = read("components/ip-navbar.js");
  const columns = [...nav.matchAll(/<div class="ipn-col"><h5>([^<]+)<\/h5>([\s\S]*?)<\/div>/g)]
    .map(([,title,items])=>[title,[...items.matchAll(/mi\("[^"]+","[^"]+","[^"]+","([^"]+)"/g)].map(([,name])=>name)]);
  assert.deepEqual(columns, [
    ["Models &amp; agents",["Model API","IPAI-3","IP3D","Managed Agents","Model Catalog"]],
    ["Compute &amp; storage",["Model Deployments","Sparkboxes","Buckets (Preview)"]],
    ["Tools &amp; apps",["Lightning Chat","Desktop App","ipx CLI","Council MCP","Tools Registry"]],
    ["Security &amp; workspace",["AI Shield","Organizations","Developer Console"]]
  ]);
  assert.doesNotMatch(nav, /GPU deployments/i);
  assert.doesNotMatch(read("index.html"), /GPU deployments/i);
  assert.match(read("index.html"), /<h3>Model deployments<\/h3>/);
  assert.match(read("components/ip-footer.js"), /Model Deployments/);
  const shared = read("styles/shared.css");
  assert.match(shared, /\.ipn-mega \{[^}]+grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(shared, /@media \(min-width: 992px\) and \(max-width: 1159px\) \{[^}]+grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
});

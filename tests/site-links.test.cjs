const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const pages = fs.readdirSync(root).filter((name) => name.endsWith(".html"));
const vercel = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
const redirected = new Set(vercel.redirects.map((rule) => rule.source));

/** Local page a link points at, or null for anything that is not a root-level .html file. */
function target(href) {
  const local = href.replace(/^https:\/\/inferenceport\.ai\//, "").replace(/^\//, "");
  if (/^[a-z]+:/i.test(local)) return null;
  const [file, anchor] = local.split("#");
  return /^[\w.-]+\.html$/.test(file) ? { file, anchor } : null;
}

test("links between site pages lead to a page and section that exist", () => {
  const broken = [];
  for (const page of pages) {
    const html = fs.readFileSync(path.join(root, page), "utf8").replace(/<script\b[\s\S]*?<\/script>/g, "");
    for (const [, href] of html.matchAll(/<a\b[^>]*?\shref="([^"]+)"/g)) {
      if (/inferenceport\.ai\/https?:/.test(href)) broken.push(`${page}: ${href}`);
      const link = target(href);
      if (!link || redirected.has(`/${link.file}`)) continue;
      const file = path.join(root, link.file);
      if (!fs.existsSync(file)) broken.push(`${page}: ${href}`);
      // The marketplace builds its model-* sections in the browser.
      else if (link.anchor && !link.anchor.startsWith("model-") && !fs.readFileSync(file, "utf8").includes(`id="${link.anchor}"`)) broken.push(`${page}: ${href}`);
    }
  }
  assert.deepEqual(broken, []);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const html = read("ip3d.html");

const models = [...html.matchAll(/<button type="button" aria-pressed="(?:true|false)" data-src="([^"]+)" data-bytes="(\d+)"([^>]*)>/g)]
  .map(([, src, bytes, rest]) => ({ src, bytes: Number(bytes), placeholder: /\bdata-placeholder\b/.test(rest) }));

test("IP3D is a discoverable page published by both builds", () => {
  assert.match(read("components/ip-navbar.js"), /\/ip3d\.html/);
  assert.match(read("components/ip-footer.js"), /\/ip3d\.html/);
  assert.match(read("sitemap.xml"), /https:\/\/inferenceport\.ai\/ip3d\.html/);
  assert.match(read("llms.txt"), /https:\/\/inferenceport\.ai\/ip3d\.html/);
  assert.match(html, /<link rel="canonical" href="https:\/\/inferenceport\.ai\/ip3d\.html">/);
  assert.match(read("build.sh"), /ip3d\.html/);
  assert.match(read("build.ps1"), /"ip3d\.html"/);
});

test("every gallery model is a real GLB of the stated size with no authorship metadata", () => {
  assert.ok(models.length > 0);
  for (const model of models) {
    const bytes = fs.readFileSync(path.join(root, model.src));
    assert.equal(bytes.length, model.bytes, model.src);
    assert.equal(bytes.toString("ascii", 0, 4), "glTF", model.src);
    const document = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
    for (const key of ["generator", "copyright", "extras"]) assert.equal(document.asset[key], undefined, `${model.src} ${key}`);
    assert.doesNotMatch(JSON.stringify(document), /"extras"/, model.src);
  }
});

test("stand-in shapes are labelled as not being IP3D output", () => {
  for (const model of models) assert.equal(model.placeholder, /placeholder/.test(model.src), model.src);
  if (models.some((model) => model.placeholder)) assert.match(html, /Placeholder shape, not IP3D output/);
});

test("the 3D library is served from this site with its license", () => {
  assert.match(read("scripts/ip3d.js"), /"\/scripts\/vendor\/ip3d-three\.min\.js"/);
  assert.ok(fs.statSync(path.join(root, "scripts/vendor/ip3d-three.min.js")).size > 0);
  assert.match(read("scripts/vendor/three.LICENSE.txt"), /MIT License/);
});

test("prices match the published 3D pricing", () => {
  for (const price of ["$0.45", "$0.49", "$0.59", "$1.09", "$1.29", "$3.09", "+$0.03"]) assert.ok(html.includes(price), price);
});

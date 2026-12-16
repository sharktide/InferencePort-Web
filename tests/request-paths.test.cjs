const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const read = file => fs.readFileSync(require("node:path").join(__dirname, "..", file), "utf8");
const html = read("index.html");

test("each request path selects one destination and links to its walkthrough", () => {
  const buttons = Array.from(html.matchAll(/<button type="button" data-path="(\w+)" aria-pressed="(\w+)" data-steps="([^"]+)" data-target="#([^"]+)"/g),
    ([, path, pressed, steps, id]) => ({
      dataset: {path, steps, target: "#" + id},
      pressed,
      addEventListener(event, listener) { this[event] = listener; },
      setAttribute(name, value) {
        assert.equal(name, "aria-pressed");
        this.pressed = value;
      }
    }));
  assert.deepEqual(buttons.map(b => b.dataset.path), ["api", "spark", "agent", "storage"]);
  assert.deepEqual(buttons.filter(b => b.pressed === "true"), [buttons[0]]);
  const caption = {};
  const diagram = {dataset:{}, querySelector: () => caption, querySelectorAll: () => buttons};
  vm.runInNewContext(read("scripts/request-paths.js"), {document:{querySelector: () => diagram}});
  for (const button of buttons.reverse()) {
    button.click();
    assert.deepEqual(buttons.filter(b => b.pressed === "true"), [button]);
    assert.equal(diagram.dataset.path, button.dataset.path);
    assert.equal(caption.textContent, button.dataset.steps);
    assert.equal(caption.href, button.dataset.target);
    assert.ok(html.includes('id="' + caption.href.slice(1) + '"'));
  }
});

test("product illustrations and console crop ship in the static build", () => {
  for (const name of ["sparkboxes.webp","ipai-3.webp","shield.webp","buckets.webp","console.webp"]) {
    assert.ok(html.includes('src="/img/motion/' + name + '"'));
    assert.ok(read("img/motion/" + name).length);
  }
  assert.match(read("build.sh"), /for d in img styles components schemas scripts/);
});

test("the unified API leads the hero and the explorer is optional", () => {
  const hero = html.slice(html.indexOf('class="lp-hero-grid"'), html.indexOf('class="lp-hero-metrics"'));
  assert.match(hero, /<h1[^>]*>.*models\.<br \/><em>One unified API\.<\/em><\/h1>/);
  assert.match(hero, /class="lp-hero-product"/);
  assert.match(hero, /src="\/img\/motion\/console\.webp"/);
  assert.match(hero, /client\.chat\.completions\.create/);
  assert.match(hero, /data-demo-open/);
  const products = html.slice(html.indexOf('id="products"'), html.indexOf('id="quickstart"'));
  assert.match(products, /<details class="route-explorer">[\s\S]*<figure class="route"/);
  assert.equal(new Set([...products.matchAll(/marketplace.html\?modality=(\w+)/g)].map(m => m[1])).size, 8);
  for (const [, target] of products.matchAll(/href="#([^"]+)"/g)) {
    assert.ok(html.includes('id="' + target + '"'), target);
  }
});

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

test("all eight distinct product renders and the console preview ship in the static build", () => {
  const gallery = html.slice(html.indexOf('class="lp-platform-layers"'), html.indexOf('class="lp-platform-addons"'));
  const services = ["model-api.webp","ipai-3.webp","sparkboxes.webp","deployments.webp","agents.webp","buckets.webp","shield.webp","lightning.webp"];
  for (const name of services) {
    assert.ok(gallery.includes('src="/img/motion/' + name + '"'), name);
    assert.ok(read("img/motion/" + name).length);
  }
  assert.equal((gallery.match(/class="lp-platform-layer"/g) || []).length, services.length);
  assert.ok(html.includes('src="/img/motion/console.webp"'));
  assert.ok(read("img/motion/console.webp").length);
  assert.match(read("build.sh"), /for d in img styles components schemas scripts/);
});

test("the complete AI cloud leads the hero, which follows the site theme", () => {
  const hero = html.slice(html.indexOf('class="lp-hero-grid"'), html.indexOf('class="lp-hero-metrics"'));
  assert.match(hero, /<h1[^>]*>AI models and<br \/><em>managed infrastructure\.<\/em><\/h1>/);
  assert.match(hero, /class="lp-hero-product"/);
  assert.match(hero, /class="lp-hero-services"/);
  assert.match(hero, /src="\/img\/motion\/console\.webp"/);
  assert.match(hero, /data-demo-open/);
  assert.doesNotMatch(hero, /One unified API|client\.chat\.completions\.create/);
  const css = read("styles/home-showcase.css");
  assert.match(css, /background:transparent;box-shadow:none;clip-path:none/);
  assert.match(css, /\[data-theme="dark"\] \.homepage \.lp-hero/);
  assert.match(css, /background:var\(--bg-alt\);color:var\(--text-body\)/);
});

test("supporting tools are compact, modalities are equal, and the explorer remains optional", () => {
  const products = html.slice(html.indexOf('id="products"'), html.indexOf('id="quickstart"'));
  assert.match(products, /<details class="route-explorer">[\s\S]*<figure class="route"/);
  assert.match(products, /class="lp-addon-grid"/);
  assert.match(products, /Council MCP/);
  assert.match(products, /Organizations/);
  assert.doesNotMatch(products, /lp-modality-showcase|Decision Models/);
  const api = html.slice(html.indexOf('id="quickstart"'), html.indexOf('id="catalog"'));
  const modalities = [...api.matchAll(/marketplace.html\?modality=(\w+)/g)].map(m => m[1]);
  assert.deepEqual(modalities, ["text","image","video","audio","3d","embedding","realtime","decision"]);
  assert.doesNotMatch(read("components/ip-navbar.js"), /"Decision Models"/);
  assert.doesNotMatch(read("components/ip-footer.js"), />Decision Models</);
  for (const [, target] of products.matchAll(/href="#([^"]+)"/g)) {
    assert.ok(html.includes('id="' + target + '"'), target);
  }
});

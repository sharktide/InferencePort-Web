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
  for (const name of ["sparkboxes.svg","ipai-3.svg","shield.svg","buckets.svg","console.webp"]) {
    assert.ok(html.includes('src="/img/motion/' + name + '"'));
    assert.ok(read("img/motion/" + name).length);
  }
  assert.match(read("build.sh"), /for d in img styles components schemas scripts/);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../scripts/marketplace-cards.js"), "utf8");

function render(model) {
  const logo = { listeners: {}, addEventListener(name, fn) { this.listeners[name] = fn; } };
  const card = { className: "", id: "", innerHTML: "",
    querySelector: (selector) => selector === ".publisher-logo" ? (/publisher-logo/.test(card.innerHTML) ? logo : null) : { before() {}, after() {} } };
  const context = {
    URL,
    window: { location: {}, InferencePortMarketplaceProviders: { createProviderDisclosure: () => null, createDataPolicy: () => null } },
    document: { createElement: () => card, addEventListener() {}, documentElement: { getAttribute: () => "light" } },
  };
  vm.runInNewContext(source, context);
  context.renderCloudCard(model);
  return { html: card.innerHTML, logo, window: context.window };
}

test("catalog text cannot add attributes or handlers to a card", () => {
  const { html, logo } = render({ id: 'a" onload="x', name: `"><img src=x onerror=x>'`, type: "<b>", publisher_url: "x';alert(1)//" });
  assert.doesNotMatch(html, /"><img src=x/);
  assert.doesNotMatch(html, /<b>/i);
  assert.doesNotMatch(html, /';alert/);
  assert.doesNotMatch(html, /" onload="/);
  assert.equal(logo.listeners.click, undefined);
});

test("quotes in names are shown as they are, and the publisher link works", () => {
  const { html, logo, window } = render({ id: "a/b", name: `The "Big" model`, publisher_url: "openai.com" });
  assert.match(html, /alt="The &quot;Big&quot; model"/);
  logo.listeners.click();
  assert.equal(window.location.href, "https://openai.com");
});

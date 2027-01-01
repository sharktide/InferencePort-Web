const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../scripts/marketplace-providers.js"), "utf8");
const html = fs.readFileSync(path.join(__dirname, "../marketplace.html"), "utf8");
const cards = fs.readFileSync(path.join(__dirname, "../scripts/marketplace-cards.js"), "utf8");
const cardCss = fs.readFileSync(path.join(__dirname, "../styles/marketplace-cards.css"), "utf8");
function harness(theme = "light") {
  function node(tag) {
    return { tag, children: [], attrs: {}, events: {}, textContent: "", append(...children) { this.children.push(...children); },
      setAttribute(key, value) { this.attrs[key] = value; }, addEventListener(key, fn) { this.events[key] = fn; } };
  }
  const document = { createElement: node, createElementNS: (_, tag) => node(tag), documentElement: { getAttribute: () => theme } };
  const window = {};
  vm.runInNewContext(source, { document, window });
  return window.InferencePortMarketplaceProviders;
}
const data = [
  { domain: "azure.com", name: "Microsoft Azure" },
  { domain: "baseten.com", name: "Baseten" },
  { domain: "fireworks.ai", name: "Fireworks AI" },
  { domain: "google.com", name: "Google Vertex" },
  { domain: "aws.com", name: "Amazon Bedrock" },
];
test("collapsed native disclosure has square logo strip, overflow and all expanded links", () => {
  const details = harness("dark").createProviderDisclosure(data);
  assert.equal(details.tag, "details");
  assert.equal(details.attrs.open, undefined);
  assert.equal(details.attrs.name, "marketplace-model-providers");
  const [summary, body] = details.children;
  assert.equal(summary.tag, "summary");
  assert.equal(summary.children[0].textContent, "5 providers");
  const strip = summary.children[1];
  assert.equal(strip.children.length, 4);
  assert.equal(strip.children[3].textContent, "+2");
  assert.equal(strip.children[0].className, "provider-logo");
  const image = strip.children[0].children[1];
  assert.match(image.src, /azure\.com\?c=.*&theme=dark$/);
  image.events.error(); assert.equal(image.hidden, true);
  image.events.load(); assert.equal(image.hidden, false);
  const links = body.children[0].children.map(li => li.children[0]);
  assert.equal(links.length, 5);
  assert.equal(links[0].href, "https://azure.microsoft.com/");
  assert.equal(links[3].href, "https://cloud.google.com/vertex-ai");
  assert.equal(links[4].href, "https://aws.amazon.com/bedrock/");
  assert.equal(links[1].target, "_blank");
  assert.equal(links[1].rel, "noopener noreferrer");
  assert.equal(links[1].children[1].children[0].attrs["aria-label"], "Vetted by InferencePort Trust & Safety");
});
test("missing providers hide the strip; reject unsafe and router domains; dedupe", () => {
  const api = harness();
  assert.equal(api.createProviderDisclosure(undefined), null);
  assert.equal(api.createProviderDisclosure([]), null);
  assert.equal(api.createProviderDisclosure([{domain:"openrouter.ai",name:"Router"},{domain:"javascript:bad",name:"Bad"}]), null);
  const result = api.normalizeProviders([data[0], {domain:" AZURE.COM ",name:"Duplicate"}, {domain:"gpu.ai",name:"Router"}, {domain:"https://bad.com",name:"Bad"}, {domain:"foo.com/path",name:"Bad"}, {domain:"foo.com",name:""}]);
  assert.equal(result.length, 1);
  assert.equal(result[0].domain, "azure.com");
  assert.equal(api.createProviderDisclosure([data[0]]).children[0].children[0].textContent, "1 provider");
});
test("cloud cards insert disclosure immediately before Open console, local cards untouched", () => {
  assert.match(html, /scripts\/marketplace-providers\.js/);
  assert.match(cards, /createProviderDisclosure\(m\.providers\);\s*if \(disclosure\) card\.querySelector\("\.btn-console"\)\.before\(disclosure\)/);
  assert.doesNotMatch(html.slice(html.indexOf("function renderLocalCard"), html.indexOf("function renderAll")), /createProviderDisclosure/);
  assert.match(cards, /querySelectorAll\("\.publisher-logo, \.provider-logo-image"\)/);
  assert.match(cardCss, /\.provider-logo \{ width: 23px; height: 23px;/);
  assert.match(cardCss, /prefers-reduced-motion: reduce/);
});

test("data handling badge says only what the catalog publishes", () => {
  const api = harness();
  const badge = (policy) => { const { tone, label } = api.dataPolicyBadge(policy); return `${tone}: ${label}`; };
  const abuse = "abuse_monitoring_only";
  assert.equal(badge({ training: false, content_access: abuse, zero_data_retention: false }),
    "ok: No training \u00b7 Abuse monitoring only");
  assert.equal(badge({ training: false, content_access: abuse, zero_data_retention: true }),
    "zdr: No training \u00b7 Full ZDR");
  assert.equal(badge({ training: true, content_access: "provider", zero_data_retention: false }),
    "warn: Trains on prompts \u00b7 Provider may keep data");
  assert.equal(badge({ training: false, content_access: null, zero_data_retention: false }),
    "unknown: No training \u00b7 Data use not confirmed");
  assert.equal(badge({ training: null, content_access: abuse, zero_data_retention: false }),
    "unknown: Training not confirmed \u00b7 Abuse monitoring only");
  assert.equal(badge({ content_access: "anything", zero_data_retention: "yes" }),
    "unknown: Training not confirmed \u00b7 Data use not confirmed");
  assert.equal(api.createDataPolicy(undefined), null);
  const line = api.createDataPolicy({ training: true });
  assert.equal(line.className, "data-policy is-warn");
  assert.match(line.title, /may be used to train/);
  assert.doesNotMatch(line.title, /\bread/i);
  assert.match(cards, /createDataPolicy\(m\.data_policy\)/);
});

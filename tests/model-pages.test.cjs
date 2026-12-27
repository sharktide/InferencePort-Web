const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const pages = require("../tools/build-model-pages.cjs");

const root = path.join(__dirname, "..");
const read = (...parts) => fs.readFileSync(path.join(...parts), "utf8");

// Made-up models, one for each billing shape the generator has to read.
const catalog = [
  { id: "acme-chat", name: "Acme <Chat>", aliases: ["acme/acme-chat", "gatewaything"], publisher_url: "acme.example",
    description: "Answers questions. Served through OpenRouter. Reads images too.",
    context_length: 128000, max_output_length: 4096, input_modalities: ["text"], output_modalities: ["text"],
    pricing: { prompt: "0.000002", completion: "0.000008" }, upstream_id: "secret-route/acme:floor",
    openrouter: { slug: "secret-route/acme" },
    providers: [{ domain: "azure.com", name: "Microsoft Azure" }, { domain: "openrouter.ai", name: "OpenRouter" }] },
  { id: "acme-picture", name: "Acme Picture", aliases: ["acme/acme-picture"], output_modalities: ["image"], pricing: { image: "0.04" } },
  { id: "acme-video", name: "Acme Video", type: "video", aliases: ["acme/acme-video"], pricing: { request: "0.1" }, max_duration_seconds: 10 },
  { id: "acme-voice", name: "Acme Voice", type: "audio", aliases: ["acme/acme-voice"], capabilities: ["tts"], billing_unit: "input_chars", price_per_1k_chars: "0.015", voices: ["ada"] },
  { id: "acme-ears", name: "Acme Ears", type: "audio", capabilities: ["transcribe"], billing_unit: "input_seconds", input_price_per_second: "0.0001", publisher_url: "acme.example" },
  { id: "acme-shape", name: "Acme Shape", type: "3d", aliases: ["acme/acme-shape"], price_tiers: { low: 0.2, high: 0.4 }, pricing: {} },
  { id: "acme-embed", name: "Acme Embed", type: "embedding", aliases: ["acme/acme-embed"], input_pricing_per_million_tokens: 0.01, pricing: {} },
  { id: "acme/decide", name: "Acme Decide", type: "decision", input_pricing_per_million_tokens: 0.05, supported_question_types: ["noul"], pricing: {} },
  { id: "acme-live", name: "Acme Live", type: "realtime", aliases: ["acme/acme-live"], input_price_per_second: "0.0002", default_session: { type: "transcription" }, pricing: {} },
  { id: "bad id; rm -rf", name: "Unsafe", output_modalities: ["text"], pricing: {} },
  { id: "acme-off", name: "Off", is_ready: false, pricing: {} },
];

function build() {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "model-pages-"));
  fs.copyFileSync(path.join(root, "marketplace.html"), path.join(out, "marketplace.html"));
  const written = pages.generate(catalog, out, { minCount: 1, date: "2026-01-02" });
  return { out, written };
}

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? files(file) : [file];
  });
}

test("writes a page, a text twin and a sitemap entry for every usable model", () => {
  const { out, written } = build();
  assert.equal(written, 9);
  const map = JSON.parse(read(out, "models/index.json"));
  assert.equal(map["acme-chat"], "/models/acme/acme-chat");
  assert.equal(map["acme/decide"], "/models/acme/decide");
  const sitemap = read(out, "sitemap-models.xml");
  const marketplace = read(out, "marketplace.html");
  for (const url of Object.values(map)) {
    assert.ok(fs.existsSync(path.join(out, url, "index.html")), url);
    assert.ok(fs.existsSync(path.join(out, `${url}.md`)), url);
    assert.ok(sitemap.includes(`<loc>https://inferenceport.ai${url}</loc>`), url);
    assert.ok(marketplace.includes(`href="${url}"`), url);
  }
});

test("the marketplace is the only list of models", () => {
  const { out } = build();
  assert.ok(!fs.existsSync(path.join(out, "models/index.html")));
  assert.doesNotMatch(read(out, "sitemap-models.xml"), /\/models\/<\/loc>/);
  const page = read(out, "models/acme/acme-chat/index.html");
  assert.match(page, /href="\/marketplace\.html\?modality=text"/);
  assert.doesNotMatch(page, /href="\/models\/(#[^"]*)?"/);
  const redirects = JSON.parse(read(root, "vercel.json")).redirects;
  for (const source of ["/models", "/models/"]) {
    assert.equal(redirects.find((r) => r.source === source)?.destination, "/marketplace.html", source);
  }
  // Running twice on one folder replaces the links rather than adding more.
  pages.generate(catalog, out, { minCount: 1 });
  assert.equal(read(out, "marketplace.html").match(/class="model-directory"/g).length, 1);
});

test("never publishes supplier routes and escapes catalog text", () => {
  const { out } = build();
  for (const file of files(out)) {
    // The marketplace's own script is not generated; only check what was added to it.
    const text = file.endsWith("marketplace.html") ? read(file).match(/<details class="model-directory">[\s\S]*?<\/details>/)[0] : read(file);
    assert.doesNotMatch(text, /secret-route|openrouter|gatewaything|:floor|rm -rf/i, file);
  }
  const page = read(out, "models/acme/acme-chat/index.html");
  assert.match(page, /Acme &lt;Chat&gt;/);
  assert.doesNotMatch(page, /<Chat>/);
  assert.match(page, /Answers questions\. Reads images too\./);
  assert.match(page, /Microsoft Azure/);
  assert.match(page, /<link rel="canonical" href="https:\/\/inferenceport\.ai\/models\/acme\/acme-chat" \/>/);
});

test("states each price in the unit the model is billed in", () => {
  const price = Object.fromEntries(pages.prepare(catalog).map((m) => [m.id, pages.headline(m)]));
  assert.equal(price["acme-chat"], "$2.00 input, $8.00 output per 1M tokens");
  assert.equal(price["acme-picture"], "$0.04 per image");
  assert.equal(price["acme-video"], "$0.10 per second");
  assert.equal(price["acme-voice"], "$0.015 per 1,000 characters");
  assert.equal(price["acme-ears"], "$0.36 per hour");
  assert.equal(price["acme-shape"], "$0.20 to $0.40 per model");
  assert.equal(price["acme-embed"], "$0.01 per 1M tokens");
  const chat = pages.prepare(catalog)[0];
  assert.match(pages.costExample(chat), /\$8\.00\.$/); // 2M in at $2 plus 0.5M out at $8
});

test("gives every kind of model the endpoint it is called on", () => {
  const endpoint = Object.fromEntries(pages.prepare(catalog).map((m) => [m.id, pages.quickstart(m).endpoint]));
  assert.deepEqual(endpoint, {
    "acme-chat": "POST /v1/chat/completions",
    "acme-picture": "POST /v1/images/generations",
    "acme-video": "POST /v1/videos/generations",
    "acme-voice": "POST /v1/audio/speech",
    "acme-ears": "POST /v1/audio/transcriptions",
    "acme-shape": "POST /v1/3d/generations",
    "acme-embed": "POST /v1/embeddings",
    "acme/decide": "POST /v1/systemone",
    "acme-live": "WebSocket /v1/realtime",
  });
});

test("refuses a short catalog so the last good deployment stays live", () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "model-pages-"));
  assert.throws(() => pages.generate(catalog, out), /expected at least 100/);
  assert.throws(() => pages.generate(undefined, out), /no data array/);
});

test("both build scripts write the pages and search engines are told about them", () => {
  assert.match(read(root, "build.sh"), /node tools\/build-model-pages\.cjs dist/);
  assert.match(read(root, "build.ps1"), /node tools\/build-model-pages\.cjs dist/);
  assert.match(read(root, "robots.txt"), /Sitemap: https:\/\/inferenceport\.ai\/sitemap-models\.xml/);
});

test("shows a base rate and add-ons apart, with the parameter for each", () => {
  const group = (label, kind, options) => ({ label, kind, options });
  const model = { id: "acme-parts", name: "Acme Parts", type: "3d", aliases: ["acme/acme-parts"], pricing: { request: "0.5" },
    price_tiers: { medium: "0.5" },
    price_components: [
      group("Geometry", "base", [{ label: "Low", price: 0.1, params: { quality: "low" } }, { label: "Medium", price: 0.2, default: true, params: { quality: "medium" } }]),
      group("Texture", "addon", [{ label: "Off", price: 0, params: { texture: false } }, { label: "4K", price: 0.3, default: true, params: { texture_size: 4096 } }]),
    ] };
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "model-pages-"));
  pages.generate([model], out, { minCount: 1, date: "2026-01-02" });
  const page = read(out, "models/acme/acme-parts/index.html");
  const text = read(out, "models/acme/acme-parts.md");
  assert.equal(pages.headline(pages.prepare([model])[0]), "From $0.10 per model");
  assert.match(page, /With nothing set, it costs <b>\$0\.50<\/b>/);
  assert.match(page, /&quot;texture_size&quot;: 4096/);
  assert.match(page, /<strong>\+\$0\.30<\/strong>/);
  const spec = JSON.parse(page.match(/data-calc="([^"]*)"/)[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
  assert.deepEqual(spec.choices.map((c) => [c.label, c.value, c.options.length]), [["Geometry", 0.2, 2], ["Texture", 0.3, 2]]);
  assert.deepEqual(spec.terms, [[1, "n", "c0"], [1, "n", "c1"]]);
  assert.match(text, /### Texture \(add-on\)/);
  assert.match(text, /- 4K: \+\$0\.30 \(`"texture_size": 4096`\), default/);

  // A half-published breakdown is ignored rather than shown wrong.
  const broken = { ...model, price_components: [group("Geometry", "base", [{ label: "Low", price: null }])] };
  assert.equal(pages.headline(pages.prepare([broken])[0]), "$0.50 per model");
});

test("sends a prompt, not an image, to a text-to-3D model", () => {
  const [model] = pages.prepare([{ id: "acme-words", supported_parameters: ["prompt", "image_urls"], output_modalities: ["3d"] }]);
  const code = JSON.stringify(pages.quickstart(model).samples);
  assert.match(code, /diving helmet/);
  assert.doesNotMatch(code, /image_urls/);
});

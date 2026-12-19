const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../src/lib/serviceTiers.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const exportsObj = {};
vm.runInNewContext(compiled, { exports: exportsObj, module: { exports: exportsObj } });
const {
  STANDARD_TIER,
  isServiceTierName,
  modelServiceTiers,
  serviceTierOptions,
  tierLabel,
  baseModelId,
  modelSelector,
  hasPublishedTierPricing,
  modelForServiceTier,
  expandServiceTiers,
} = exportsObj;

const marketplaceSource = fs.readFileSync(path.join(__dirname, "../../scripts/marketplace-cards.js"), "utf8");
const marketplaceExports = vm.runInNewContext(
  marketplaceSource + "\n;({ serviceTierNames, tierLabel })",
  { document: { addEventListener() {} } },
);

test("collects valid non-standard tiers without duplicates", () => {
  assert.deepEqual(
    [...modelServiceTiers({ service_tiers: ["standard", "flex", "auto", "default", "priority", "flex", "bad!", "", "flex_2", "flex-3"] })],
    ["flex", "priority", "flex_2", "flex-3"],
  );
  for (const value of [undefined, null, "flex", {}, [], [1, "flex"]]) {
    assert.deepEqual([...modelServiceTiers(value)], []);
  }
});

test("tier names follow the catalog rules", () => {
  assert.equal(isServiceTierName("flex"), true);
  assert.equal(isServiceTierName("flex_2-fast"), true);
  assert.equal(isServiceTierName("Flex"), false);
  assert.equal(isServiceTierName("standard"), false);
  assert.equal(isServiceTierName("auto"), false);
  assert.equal(isServiceTierName("default"), false);
  assert.equal(isServiceTierName(""), false);
  assert.equal(isServiceTierName("-flex"), false);
  assert.equal(isServiceTierName(42), false);
});

test("every catalog model offers standard plus its published tiers", () => {
  assert.deepEqual([...serviceTierOptions({ service_tiers: ["standard", "flex", "priority"] })], ["standard", "flex", "priority"]);
  assert.deepEqual([...serviceTierOptions({ service_tiers: ["standard"] })], ["standard"]);
  assert.deepEqual([...serviceTierOptions({})], ["standard"]);
  assert.deepEqual([...serviceTierOptions(null)], ["standard"]);
  assert.equal(STANDARD_TIER, "standard");
});

test("uses catalog identity for variants and workspace aliases", () => {
  assert.equal(baseModelId({ id: "sam-3d-objects:priority", base_model: "sam-3d-objects" }), "sam-3d-objects");
  assert.equal(baseModelId({ id: "workspace-alias:priority", base_model: "workspace-alias", resolved_model: "trellis2" }), "trellis2");
  assert.equal(baseModelId({ id: "author/model:free" }), "author/model:free");
  assert.equal(baseModelId(undefined), "");
});

test("builds selectors from exact catalog IDs", () => {
  assert.equal(modelSelector("trellis2", "flex"), "trellis2:flex");
  assert.equal(modelSelector("trellis2", "Priority"), "trellis2:priority");
  assert.equal(modelSelector("trellis2", "standard"), "trellis2");
  assert.equal(modelSelector("trellis2", "auto"), "trellis2");
  assert.equal(modelSelector("trellis2", "default"), "trellis2");
  assert.equal(modelSelector("trellis2", ""), "trellis2");
  assert.equal(modelSelector("acme/model:free", "standard"), "acme/model:free");
  assert.equal(modelSelector("acme/model:free", "priority"), "acme/model:free:priority");
  assert.equal(modelSelector("my-model", "invalid!"), "my-model");
  assert.equal(modelSelector("my-alias", "flex"), "my-alias:flex");
});

test("labels tiers and exposes published tier pricing", () => {
  const model = {
    id: "deepseek-v4.1-flash-1214",
    pricing: { prompt: "0.00000015", completion: "0.0000006", request: "0" },
    is_free: false,
    input_pricing_per_million_tokens: "0.15",
    service_tiers: ["standard", "flex", "spot"],
    service_tier_pricing: {
      flex: { pricing: { prompt: "0.00000025", completion: "0.000001" }, is_free: false },
    },
  };
  assert.equal(tierLabel("standard"), "Standard");
  assert.equal(tierLabel("spot"), "Spot");
  assert.equal(tierLabel("priority-1"), "Priority-1");
  assert.equal(hasPublishedTierPricing(model, "standard"), true);
  assert.equal(hasPublishedTierPricing(model, "flex"), true);
  assert.equal(hasPublishedTierPricing(model, "spot"), false);
  assert.equal(hasPublishedTierPricing({ service_tier_pricing: { spot: { is_free: false } } }, "spot"), false);

  const flex = modelForServiceTier(model, "flex");
  assert.equal(flex.service_tier, "flex");
  assert.equal(flex.pricing.prompt, "0.00000025");
  assert.equal(flex.pricing.completion, "0.000001");
  assert.equal(flex.is_free, false);
  assert.equal(Object.hasOwn(flex, "input_pricing_per_million_tokens"), false);
  assert.equal(model.pricing.prompt, "0.00000015");
  assert.equal(Object.hasOwn(model, "service_tier"), false);
  assert.equal(modelForServiceTier(model, "standard"), model);
  assert.equal(modelForServiceTier(model, "spot"), model);
});

test("expands catalog models into base and tier variants", () => {
  const base = {
    id: "trellis2",
    name: "Microsoft Trellis 2",
    type: "3D",
    output_modalities: ["3d"],
    service_tiers: ["standard", "flex", "priority"],
    service_tier_pricing: {
      flex: {
        pricing: { prompt: "0", completion: "0", image: "0", request: "0.19", input_cache_read: "0" },
        billing_unit: "model",
        is_free: false,
        price_per_model: 0.19,
        price_tiers: { low: 0.15, medium: 0.19, high: 0.25 },
      },
    },
    pricing: { request: "0.29" },
    billing_unit: "model",
    is_free: false,
    price_per_model: 0.29,
    price_tiers: { low: 0.24, medium: 0.29, high: 0.35 },
    input_pricing_per_million_tokens: 0.1,
    api_url: ["https://example.test/3d"],
  };
  const plain = { id: "plain-model", service_tiers: ["standard"] };
  const input = [base, plain, null];
  const expanded = expandServiceTiers(input);

  assert.deepEqual([...expanded.map((m) => m.id)], ["trellis2", "trellis2:flex", "trellis2:priority", "plain-model"]);
  const flex = expanded[1];
  assert.equal(flex.service_tier, "flex");
  assert.equal(flex.base_model, "trellis2");
  assert.equal(flex.name, "Microsoft Trellis 2");
  assert.equal(flex.billing_unit, "model");
  assert.equal(flex.is_free, false);
  assert.equal(flex.pricing.request, "0.19");
  assert.equal(flex.price_per_model, 0.19);
  assert.deepEqual({ ...flex.price_tiers }, { low: 0.15, medium: 0.19, high: 0.25 });
  assert.equal(Object.hasOwn(flex, "input_pricing_per_million_tokens"), false);
  assert.equal(Object.hasOwn(flex, "service_tier_pricing"), false);
  assert.deepEqual([...flex.output_modalities], ["3d"]);
  assert.deepEqual([...flex.api_url], ["https://example.test/3d"]);
  assert.deepEqual([...flex.service_tiers], []);

  // A tier without published pricing must not show the base model's rates.
  const priority = expanded[2];
  assert.equal(priority.service_tier, "priority");
  for (const field of ["pricing", "price_per_model", "price_tiers", "input_pricing_per_million_tokens", "billing_unit", "is_free"]) {
    assert.equal(Object.prototype.hasOwnProperty.call(priority, field), false, `${field} should be omitted from unpublished tier variants`);
  }

  // The base entry is not mutated.
  assert.equal(Object.prototype.hasOwnProperty.call(base, "service_tier"), false);
  assert.equal(base.price_per_model, 0.29);
  assert.deepEqual([...base.service_tiers], ["standard", "flex", "priority"]);
  assert.equal(base.service_tier_pricing.flex.price_per_model, 0.19);
  // Variants are not expanded again.
  assert.deepEqual([...modelServiceTiers(flex)], []);
  assert.deepEqual([...expandServiceTiers(null)], []);
});

test("keeps exact catalog IDs ahead of generated selectors", () => {
  const base = { id: "model", service_tiers: ["flex", "priority"] };
  const existing = { id: "model:flex", name: "Exact model" };
  const results = expandServiceTiers([base, existing]);
  assert.deepEqual([...results.map((model) => model.id)], ["model", "model:priority", "model:flex"]);
  assert.equal(results[2], existing);
});

test("Marketplace shows standard plus valid tiers on every cloud card", () => {
  assert.ok(marketplaceSource.includes('class="model-card-tiers"'));
  assert.deepEqual(
    [...marketplaceExports.serviceTierNames({ service_tiers: ["standard", "flex", "auto", "default", "spot", "flex", "bad!", ""] })],
    ["standard", "flex", "spot"],
  );
  assert.deepEqual([...marketplaceExports.serviceTierNames({})], ["standard"]);
  assert.deepEqual([...marketplaceExports.serviceTierNames(null)], ["standard"]);
  // Console and Marketplace must agree on tier names and labels.
  for (const model of [{}, { service_tiers: ["standard", "flex", "spot"] }, { service_tiers: ["auto", "priority", "bad!"] }]) {
    assert.deepEqual([...marketplaceExports.serviceTierNames(model)], [...serviceTierOptions(model)]);
  }
  for (const name of ["standard", "spot", "priority-1", "flex_2"]) {
    assert.equal(marketplaceExports.tierLabel(name), tierLabel(name));
  }
});

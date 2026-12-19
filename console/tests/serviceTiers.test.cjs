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
  splitServiceTier,
  baseModelId,
  modelSelector,
  expandServiceTiers,
} = exportsObj;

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

test("standard is offered only when a model publishes other tiers", () => {
  assert.deepEqual([...serviceTierOptions({ service_tiers: ["standard", "flex", "priority"] })], ["standard", "flex", "priority"]);
  assert.deepEqual([...serviceTierOptions({ service_tiers: ["standard"] })], []);
  assert.deepEqual([...serviceTierOptions({})], []);
  assert.equal(STANDARD_TIER, "standard");
});

test("splits model tier selectors and resolves base ids", () => {
  assert.deepEqual({ ...splitServiceTier("claude-fable-5:flex") }, { base: "claude-fable-5", tier: "flex" });
  assert.deepEqual({ ...splitServiceTier("acme/claude-fable-5:Priority") }, { base: "acme/claude-fable-5", tier: "priority" });
  assert.deepEqual({ ...splitServiceTier("claude-fable-5:standard") }, { base: "claude-fable-5", tier: "standard" });
  assert.deepEqual({ ...splitServiceTier("claude-fable-5") }, { base: "claude-fable-5", tier: null });
  assert.deepEqual({ ...splitServiceTier("claude-fable-5:$$") }, { base: "claude-fable-5:$$", tier: null });
  assert.deepEqual({ ...splitServiceTier(":flex") }, { base: ":flex", tier: null });
  assert.deepEqual({ ...splitServiceTier(null) }, { base: "", tier: null });

  assert.equal(baseModelId("sam-3d-objects:priority"), "sam-3d-objects");
  assert.equal(baseModelId("trellis2") , "trellis2");
  assert.equal(baseModelId(undefined), "");
});

test("builds model selectors without double suffixes", () => {
  assert.equal(modelSelector("trellis2", "flex"), "trellis2:flex");
  assert.equal(modelSelector("trellis2", "Priority"), "trellis2:priority");
  assert.equal(modelSelector("trellis2", "standard"), "trellis2");
  assert.equal(modelSelector("trellis2", "auto"), "trellis2");
  assert.equal(modelSelector("trellis2", "default"), "trellis2");
  assert.equal(modelSelector("trellis2", ""), "trellis2");
  assert.equal(modelSelector("trellis2:flex", "flex"), "trellis2:flex");
  assert.equal(modelSelector("trellis2:flex", "priority"), "trellis2:priority");
  assert.equal(modelSelector("my-alias", "flex"), "my-alias:flex");
});

test("expands catalog models into base and tier variants", () => {
  const base = {
    id: "trellis2",
    name: "Microsoft Trellis 2",
    type: "3D",
    output_modalities: ["3d"],
    service_tiers: ["standard", "flex", "priority"],
    pricing: { request: "0.29" },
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
  assert.deepEqual([...flex.output_modalities], ["3d"]);
  assert.deepEqual([...flex.api_url], ["https://example.test/3d"]);
  assert.deepEqual([...flex.service_tiers], []);
  for (const field of ["pricing", "price_per_model", "price_tiers", "input_pricing_per_million_tokens"]) {
    assert.equal(Object.prototype.hasOwnProperty.call(flex, field), false, `${field} should be omitted from tier variants`);
  }
  // The base entry is not mutated.
  assert.equal(Object.prototype.hasOwnProperty.call(base, "service_tier"), false);
  assert.equal(base.price_per_model, 0.29);
  assert.deepEqual([...base.service_tiers], ["standard", "flex", "priority"]);
  // Variants are not expanded again.
  assert.deepEqual([...modelServiceTiers(flex)], []);
  assert.deepEqual([...expandServiceTiers(null)], []);
});

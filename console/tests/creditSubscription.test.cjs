const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../src/lib/creditSubscription.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const lib = {};
vm.runInNewContext(compiled, { exports: lib, module: { exports: lib } });

const terms = { enabled: true, bonus_every_months: 3, bonus_percent: 10 };
const pack = (pack_id) => ({ pack_id, credits: 10, amount_cents: 1000, currency: "usd" });
const state = (subscription) => ({ terms, subscription, loyalty: { months_paid: 2, paid_cents: 2000 } });
const active = (extra) => ({ status: "active", cancel_at_period_end: false, current: pack("pack_10"), pending: null, ...extra });
const options = (value, id) => [...lib.buyOptions(value, id)];

test("bonus follows the pack price, and progress follows money paid", () => {
  assert.equal(lib.fullBonusCents(terms, 10), 300);
  assert.equal(lib.fullBonusCents(terms, 500), 15000);
  assert.equal(lib.accruedBonusCents(state(active())), 200);
});

test("buy offers subscribe only without a subscription", () => {
  assert.deepEqual(options(null, "pack_10"), ["once"]);
  assert.deepEqual(options({ ...state(null), terms: { ...terms, enabled: false } }, "pack_10"), ["once"]);
  assert.deepEqual(options(state(null), "pack_10"), ["once", "subscribe"]);
  assert.deepEqual(options(state(active()), "pack_50"), ["once", "switch"]);
  assert.deepEqual(options(state(active()), "pack_10"), ["once"]);
});

test("a pending change can be reverted and unsafe states cannot switch", () => {
  const pending = state(active({ pending: pack("pack_50") }));
  assert.deepEqual(options(pending, "pack_10"), ["once", "switch"]);
  assert.deepEqual(options(pending, "pack_50"), ["once"]);
  assert.deepEqual(options(state(active({ status: "past_due" })), "pack_50"), ["once"]);
  assert.deepEqual(options(state(active({ cancel_at_period_end: true })), "pack_50"), ["once"]);
});

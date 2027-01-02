const test = require("node:test");
const assert = require("node:assert/strict");
const { formatMeter, meterPercent } = require("./load.cjs")("lib/planMeters.ts");

test("an unlimited allowance says so", () => {
  const meter = { used: 12, limit: null, remaining: null };
  assert.equal(formatMeter(meter), "12 used (unlimited)");
  assert.equal(meterPercent(meter), null);
});

test("limited and missing allowances are unchanged", () => {
  assert.equal(formatMeter({ used: 3, limit: 10, remaining: 7 }), "3 / 10 (7 remaining)");
  assert.equal(formatMeter({ used: 12, limit: 10 }), "12 / 10 (0 remaining)");
  assert.equal(meterPercent({ used: 3, limit: 10 }), 30);
  for (const meter of [undefined, {}, { used: 1 }]) assert.equal(formatMeter(meter), "No plan meter reported");
});

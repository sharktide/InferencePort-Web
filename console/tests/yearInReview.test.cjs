const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function loadTs(file, requireMap = {}) {
  const source = fs.readFileSync(file, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const moduleScope = { exports: {} };
  vm.runInNewContext(compiled, {
    exports: moduleScope.exports, module: moduleScope,
    require: (id) => {
      if (Object.prototype.hasOwnProperty.call(requireMap, id)) return requireMap[id];
      throw new Error("Unexpected require: " + id);
    },
    Date, Math, Map, Set, Number, String, Array, RegExp, Object, Intl,
  });
  return moduleScope.exports;
}

const analytics = loadTs(path.join(__dirname, "../src/lib/usageAnalytics.ts"));
const yearLib = loadTs(path.join(__dirname, "../src/lib/yearInReview.ts"), { "./usageAnalytics": analytics });
const { buildYearInReview, compactNumber, formatCreditTotal, percentLabel, formatHour, formatDayShort, modalityLabel, formatMonthLong, hasMixedUsageEvents, usageEventNoun, ledgerCoverageNote, modalityHeadline, headlineUnitDetail, plural } = yearLib;

const entries = [
  { id: "a", entry_type: "usage", model: "alpha", usage_kind: "text", delta_credits: -3, units: 1000, unit_label: "tokens", source: "v1_chat", created_at: "2026-01-02T03:10:00Z" },
  { id: "b", entry_type: "usage", model: "alpha", usage_kind: "text", delta_credits: -0.5, units: 500, unit_label: "tokens", source: "fractional_text", metadata: { request_count: 4 }, created_at: "2026-01-03T03:20:00Z" },
  { id: "c", entry_type: "usage", model: "beta", usage_kind: "image", delta_credits: -2, units: 3, unit_label: "images", source: "v1_images", created_at: "2026-02-10T14:00:00Z" },
  { id: "d", entry_type: "usage", model: "storage", usage_kind: "storage", delta_credits: -0.25, source: "buckets", metadata: { bucket_id: "b1" }, created_at: "2026-02-11T15:00:00Z" },
  { id: "e", entry_type: "purchase", delta_credits: 10, created_at: "2026-02-12T00:00:00Z" },
  { id: "f", entry_type: "usage", usage_kind: "rounding", source: "fractional_rounding", delta_credits: -0.0001, created_at: "2026-02-20T00:00:00Z" },
  { id: "g", entry_type: "usage", model: "old", usage_kind: "text", delta_credits: -9, created_at: "2025-12-31T23:59:59Z" },
  { id: "h", entry_type: "usage", model: "next", usage_kind: "text", delta_credits: -9, created_at: "2027-01-01T00:00:00Z" },
];

const close = (actual, expected, epsilon = 1e-9) => assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`);

test("2026 totals include only 2026 usage and keep services separate from model API", () => {
  const result = buildYearInReview(entries, 2026);
  assert.equal(result.totals.requests, 7);
  assert.equal(result.totals.apiRequests, 6);
  close(result.totals.credits, 5.7501);
  close(result.totals.apiCredits, 5.5);
  close(result.totals.nonApiCredits, 0.2501);
  assert.equal(result.totals.tokens, 1500);
  assert.equal(result.totals.activeDays, 4);
  assert.equal(result.totals.modelCount, 2);
  assert.equal(result.totals.modalityCount, 2);
  close(result.months.reduce((sum, month) => sum + month.credits, 0), 5.7501);
  close(result.services.reduce((sum, service) => sum + service.credits, 0), 5.7501);
  assert.deepEqual(result.services.map((service) => service.key), ["api", "storage", "rounding"]);
  assert.equal(result.units[0].label, "tokens");
  assert.equal(result.units[0].total, 1500);
  assert.equal(result.units[1].label, "images");
  assert.equal(result.units[1].total, 3);
});

test("model podium, modality shares and biggest charge follow the ledger", () => {
  const result = buildYearInReview(entries, 2026);
  assert.equal(result.modelShareBasis, "credits");
  assert.equal(result.topModels.length, 2);
  assert.equal(result.topModels[0].name, "alpha");
  close(result.topModels[0].share, 3.5 / 5.5);
  assert.equal(result.topModels[0].requests, 5);
  assert.equal(result.topModels[1].name, "beta");
  assert.equal(result.modalityShareBasis, "requests");
  assert.equal(result.modalities[0].key, "text");
  close(result.modalities[0].share, 5 / 6);
  assert.equal(result.modalities[0].unitLabel, "tokens");
  assert.equal(result.modalities[1].label, "Image");
  assert.equal(result.biggestCharge.label, "alpha");
  close(result.biggestCharge.credits, 3);
});

test("month bins, rhythm, streak and persona are derived from UTC activity", () => {
  const result = buildYearInReview(entries, 2026);
  assert.equal(result.months.length, 12);
  assert.equal(result.months[0].label, "Jan");
  close(result.months[0].credits, 3.5);
  assert.equal(result.months[0].requests, 5);
  close(result.months[1].credits, 2.2501);
  assert.equal(result.peakMonth.month, 1);
  assert.equal(result.busiestDay.date, "2026-01-02");
  assert.equal(result.busiestDay.label, "Jan 2");
  assert.equal(result.busiestHour.hour, 3);
  assert.equal(result.busiestHour.requests, 5);
  close(result.busiestHour.share, 5 / 7);
  assert.equal(result.busiestWeekday.label, "Saturday");
  assert.equal(result.busiestWeekday.requests, 4);
  assert.equal(result.longestStreak.days, 2);
  assert.equal(result.longestStreak.start, "2026-01-02");
  assert.equal(result.longestStreak.end, "2026-01-03");
  assert.equal(result.firstActivity, "2026-01-02");
  assert.equal(result.lastActivity, "2026-02-11");
  assert.equal(result.persona.id, "loyalist");
  assert.equal(result.persona.title, "Monolith");
  assert.equal(result.hours.length, 24);
  assert.equal(result.hours[3], 5);
  assert.equal(result.hours.reduce((sum, count) => sum + count, 0), result.totals.requests);
  assert.match(result.persona.proof, /alpha/);
});

test("night owl persona uses the busiest UTC hour and streaks cross month boundaries", () => {
  const rows = [
    { entry_type: "usage", model: "m", usage_kind: "text", delta_credits: -0.1, source: "fractional_text", metadata: { request_count: 3 }, created_at: "2026-03-30T23:05:00Z" },
    { entry_type: "usage", model: "m", usage_kind: "text", delta_credits: -0.1, created_at: "2026-03-31T23:30:00Z" },
    { entry_type: "usage", model: "m", usage_kind: "text", delta_credits: -0.1, created_at: "2026-04-01T00:30:00Z" },
    { entry_type: "usage", model: "m", usage_kind: "text", delta_credits: 0, source: "fractional_text", metadata: { request_count: 4 }, created_at: "2026-04-02T23:10:00Z" },
  ];
  const result = buildYearInReview(rows, 2026);
  assert.equal(result.totals.requests, 9);
  close(result.totals.credits, 0.3);
  assert.equal(result.totals.activeDays, 4);
  assert.equal(result.longestStreak.days, 4);
  assert.equal(result.longestStreak.start, "2026-03-30");
  assert.equal(result.longestStreak.end, "2026-04-02");
  assert.equal(result.busiestHour.hour, 23);
  assert.equal(result.busiestHour.requests, 8);
  assert.equal(result.persona.id, "night-owl");
  assert.equal(result.persona.proof, "Your busiest hour was 23:00 UTC, with 89% of your requests.");
});

test("persona priority: modality range beats model count, model range beats the fallback", () => {
  const kinds = ["text", "image", "video", "audio"];
  const mixed = kinds.map((kind, index) => ({
    entry_type: "usage", model: "model-" + index, usage_kind: kind, delta_credits: -1, created_at: "2026-05-0" + (index + 1) + "T12:00:00Z",
  }));
  const shifter = buildYearInReview(mixed, 2026);
  assert.equal(shifter.totals.modalityCount, 4);
  assert.equal(shifter.persona.id, "shape-shifter");

  const manyModels = Array.from({ length: 8 }, (_, index) => ({
    entry_type: "usage", model: "model-" + index, usage_kind: "text", delta_credits: -1, created_at: "2026-06-0" + (index + 1) + "T12:00:00Z",
  }));
  const pathfinder = buildYearInReview(manyModels, 2026);
  assert.equal(pathfinder.totals.modelCount, 8);
  assert.equal(pathfinder.persona.id, "pathfinder");
});

test("empty or out-of-year ledgers produce a quiet, safe recap", () => {
  const result = buildYearInReview([{ entry_type: "usage", delta_credits: -1, model: "m", usage_kind: "text", created_at: "2025-06-01T00:00:00Z" }], 2026);
  assert.equal(result.persona, null);
  assert.equal(result.topModels.length, 0);
  assert.equal(result.months.length, 12);
  assert.ok(result.months.every((month) => month.credits === 0 && month.requests === 0));
  assert.equal(result.peakMonth, null);
  assert.equal(result.busiestHour, null);
  assert.equal(result.busiestWeekday, null);
  assert.equal(result.longestStreak, null);
  assert.equal(result.biggestCharge, null);
  assert.equal(result.firstActivity, null);
  assert.equal(result.totals.requests, 0);
});

test("storage-only ledgers get grammatical All-Rounder copy and mixed-event detection", () => {
  const storageRow = (id, createdAt) => ({ id, entry_type: "usage", model: "storage", usage_kind: "storage", delta_credits: -0.25, source: "buckets", metadata: { bucket_id: "b1" }, created_at: createdAt });
  const single = buildYearInReview([storageRow("s1", "2026-02-11T15:00:00Z")], 2026);
  assert.equal(single.totals.requests, 1);
  assert.equal(single.totals.apiRequests, 0);
  assert.equal(single.totals.modelCount, 0);
  assert.equal(single.totals.modalityCount, 0);
  assert.equal(single.persona.id, "all-rounder");
  assert.equal(single.persona.title, "Load Balanced");
  assert.equal(single.persona.proof, "You logged 1 usage event on 1 active day.");
  assert.equal(hasMixedUsageEvents(single.totals), true);
  assert.equal(hasMixedUsageEvents({ requests: 3, apiRequests: 3 }), false);

  const multi = buildYearInReview([
    storageRow("s1", "2026-02-11T15:00:00Z"),
    storageRow("s2", "2026-02-11T16:00:00Z"),
    storageRow("s3", "2026-02-12T15:00:00Z"),
    storageRow("s4", "2026-02-12T16:00:00Z"),
  ], 2026);
  assert.equal(multi.totals.requests, 4);
  assert.equal(multi.totals.activeDays, 2);
  assert.equal(multi.persona.id, "all-rounder");
  assert.equal(multi.persona.proof, "You logged 4 usage events on 2 active days.");
});

test("text-only, image-only and truncated copy use accurate labels", () => {
  const textOnly = buildYearInReview([
    { entry_type: "usage", model: "m", usage_kind: "text", delta_credits: -0.1, units: 1200, unit_label: "tokens", created_at: "2026-04-01T10:00:00Z" },
  ], 2026);
  assert.equal(textOnly.modalities.length, 1);
  const textCopy = modalityHeadline(textOnly.modalities, 2026);
  assert.equal(textCopy.heading, "Your only modality was Text.");
  assert.equal(textCopy.lead, "You used one modality for model calls in 2026.");
  assert.equal(usageEventNoun(textOnly.totals), "request");
  const textUnit = headlineUnitDetail(textOnly);
  assert.equal(textUnit.label, "Tokens processed");
  assert.equal(textUnit.value, 1200);
  assert.equal(textUnit.unit, "tokens");

  const imageOnly = buildYearInReview([
    { entry_type: "usage", model: "img", usage_kind: "image", delta_credits: -1, units: 3, unit_label: "images", created_at: "2026-04-02T10:00:00Z" },
  ], 2026);
  assert.equal(usageEventNoun(imageOnly.totals), "request");
  const imageUnit = headlineUnitDetail(imageOnly);
  assert.equal(imageUnit.label, "Usage units");
  assert.equal(imageUnit.value, 3);
  assert.equal(imageUnit.unit, "images");

  assert.equal(ledgerCoverageNote(2026, 500), "Based on your 500 most recent wallet records. This ledger endpoint returns only the newest 500 records per view, so earlier 2026 activity may be missing.");
  assert.equal(ledgerCoverageNote(2026, 720, 220), "Based on your 720 most recent wallet records, including 220 saved in this browser. This ledger endpoint returns only the newest 500 records per view, so earlier 2026 activity may be missing.");
  assert.equal(plural(1, "request"), "request");
  assert.equal(plural(2, "usage event"), "usage events");
});

test("shape shifter keeps modality label casing such as 3D models", () => {
  const kinds = ["text", "image", "video", "audio", "model3d"];
  const wide = buildYearInReview(kinds.map((kind, index) => ({
    entry_type: "usage", model: "model-" + index, usage_kind: kind, delta_credits: -1, created_at: "2026-07-0" + (index + 1) + "T12:00:00Z",
  })), 2026);
  assert.equal(wide.persona.id, "shape-shifter");
  assert.match(wide.persona.proof, /3D models/);
  assert.doesNotMatch(wide.persona.proof, /3d models/);
});

test("day activity and the Monday-first calendar map 2026 UTC days", () => {
  const result = buildYearInReview(entries, 2026);
  assert.deepEqual(result.dayActivity.map((day) => day.date), ["2026-01-02", "2026-01-03", "2026-02-10", "2026-02-11"]);
  assert.equal(result.dayActivity[0].requests, 1);
  assert.equal(result.dayActivity[0].credits, 3);
  assert.equal(result.dayActivity[1].requests, 4);

  const calendar = yearLib.buildYearCalendar(2026, result.dayActivity);
  assert.equal(calendar.weeks.length, 53);
  assert.equal(calendar.months.length, 12);
  assert.equal(calendar.months[0].label, "Jan");
  assert.equal(calendar.months[0].week, 0);
  assert.equal(calendar.weeks[0][0], undefined);
  assert.equal(calendar.weeks[0][3], null);
  assert.equal(calendar.weeks[0][4].date, "2026-01-02");
  assert.equal(calendar.weeks[0][5].requests, 4);
  assert.equal(calendar.weeks[0][6], null);
  assert.equal(calendar.weeks[6][1].date, "2026-02-10");
  assert.equal(calendar.weeks[52][3], null);
  assert.equal(calendar.weeks[52][4], undefined);
});

test("yearInReviewHref respects the console subdomain and keeps the query string", () => {
  const tabs = loadTs(path.join(__dirname, "../src/lib/consoleTabs.ts"), {
    "./consoleSections": { PERSONAL_ITEMS: {}, ORG_SECTION_ORDER: [] },
  });
  assert.equal(tabs.YEAR_IN_REVIEW_SLUG, "2026");
  assert.equal(tabs.yearInReviewHref("inferenceport.ai"), "/console/2026/");
  assert.equal(tabs.yearInReviewHref("www.inferenceport.ai"), "/console/2026/");
  assert.equal(tabs.yearInReviewHref("console.inferenceport.ai"), "/2026/");
  assert.equal(tabs.yearInReviewHref("inferenceport.ai", "?staging=true"), "/console/2026/?staging=true");
  assert.equal(tabs.yearInReviewHref("console.inferenceport.ai", "?staging=true"), "/2026/?staging=true");
  assert.equal(tabs.yearInReviewHref("inferenceport.ai", "staging=true"), "/console/2026/?staging=true");
  assert.equal(tabs.yearInReviewHref("inferenceport.ai", ""), "/console/2026/");
});

test("Featherless deployment fees do not count as the biggest single charge", () => {
  const fee = {
    entry_type: "usage", model: "featherless-deployed", usage_kind: "deployment", delta_credits: -25,
    source: "v1_deploy_fee", units: 1, unit_label: "models", metadata: { deployment_id: "dep-1" },
    created_at: "2026-03-01T00:00:00Z",
  };
  const rows = [
    { entry_type: "usage", model: "alpha", usage_kind: "text", delta_credits: -2, units: 100, unit_label: "tokens", created_at: "2026-03-02T00:00:00Z" },
    fee,
  ];
  const result = buildYearInReview(rows, 2026);
  assert.equal(result.biggestCharge.label, "alpha");
  close(result.biggestCharge.credits, 2);
  close(result.totals.credits, 27);

  const feeOnly = buildYearInReview([fee], 2026);
  assert.equal(feeOnly.biggestCharge, null);
  close(feeOnly.totals.credits, 25);
});

test("council surcharge rows do not appear as models", () => {
  const rows = [
    { entry_type: "usage", model: "alpha", usage_kind: "text", delta_credits: -2, units: 100, unit_label: "tokens", created_at: "2026-04-01T00:00:00Z" },
    { entry_type: "usage", model: "council-basic", usage_kind: "text", source: "council_mcp", unit_label: "council_surcharge", delta_credits: -1, metadata: { type: "council_surcharge" }, created_at: "2026-04-02T00:00:00Z" },
    { entry_type: "usage", model: "council-basic", usage_kind: "text", source: "council_mcp_refund", unit_label: "council_surcharge_refund", delta_credits: 1, metadata: { reason: "council_failed" }, created_at: "2026-04-03T00:00:00Z" },
  ];
  const result = buildYearInReview(rows, 2026);
  assert.deepEqual(result.topModels.map((model) => model.name), ["alpha"]);
  assert.equal(result.totals.modelCount, 1);
  assert.equal(result.topModels.some((model) => model.name.startsWith("council-")), false);
  close(result.topModels[0].share, 1);
  close(result.totals.credits, 3);
});

test("model stats and biggest charge use friendly catalog names", () => {
  const names = yearLib.buildModelNameMap({
    data: [
      { id: "openai/gpt-4o-mini", name: "GPT-4o mini", type: "text" },
      { upstream_id: "anthropic/claude-x", name: "Claude X", type: "text" },
      { id: "agent/support", name: "Support", type: "agent", owned_by: "acme" },
    ],
  });
  assert.equal(names["openai/gpt-4o-mini"], "GPT-4o mini");
  assert.equal(names["anthropic/claude-x"], "Claude X");
  assert.equal(names["agent/support"], "@acme/Support");

  const rows = [
    { entry_type: "usage", model: "openai/gpt-4o-mini", usage_kind: "text", delta_credits: -3, units: 100, unit_label: "tokens", created_at: "2026-05-01T00:00:00Z" },
    { entry_type: "usage", model: "anthropic/claude-x", usage_kind: "text", delta_credits: -1, units: 100, unit_label: "tokens", created_at: "2026-05-02T00:00:00Z" },
    { entry_type: "usage", model: "retired/slug", usage_kind: "text", delta_credits: -0.5, units: 100, unit_label: "tokens", created_at: "2026-05-03T00:00:00Z" },
  ];
  const result = buildYearInReview(rows, 2026, names);
  assert.deepEqual(result.topModels.map((model) => model.name), ["GPT-4o mini", "Claude X", "retired/slug"]);
  assert.equal(result.biggestCharge.label, "GPT-4o mini");
});

test("display formatters stay deterministic and compact", () => {
  assert.equal(compactNumber(12345), "12,345");
  assert.equal(compactNumber(123456), "123K");
  assert.equal(compactNumber(1500000), "1.5M");
  assert.equal(compactNumber(2000000000), "2B");
  assert.equal(formatCreditTotal(0), "0");
  assert.equal(formatCreditTotal(12.5), "12.50");
  assert.equal(formatCreditTotal(1234.5678), "1,234.5678");
  assert.equal(formatCreditTotal(0.0001), "0.0001");
  assert.equal(percentLabel(0.63636), "64");
  assert.equal(percentLabel(0.05), "5");
  assert.equal(percentLabel(0.006), "<1");
  assert.equal(formatHour(3), "03:00");
  assert.equal(formatDayShort("2026-03-14T12:00:00Z"), "Mar 14");
  assert.equal(formatMonthLong(10), "October");
  assert.equal(modalityLabel("model3d"), "3D models");
  assert.equal(modalityLabel("custom"), "Custom");
});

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
const { buildYearInReview, compactNumber, formatCreditTotal, percentLabel, formatHour, formatDayShort, modalityLabel, formatMonthLong, hasMixedUsageEvents, usageEventNoun, ledgerCoverageNote, modalityHeadline, headlineUnitDetail, plural, PERSONA_RULES } = yearLib;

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
  assert.equal(result.persona.id, "comeback-kid");
  assert.equal(result.persona.title, "Comeback Kid");
  assert.equal(result.hours.length, 24);
  assert.equal(result.hours[3], 5);
  assert.equal(result.hours.reduce((sum, count) => sum + count, 0), result.totals.requests);
  assert.match(result.persona.proof, /Feb 10/);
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

test("persona range: four modalities are a Taster or Multimedia Maker, eight models are a Pathfinder", () => {
  const spacedTimes = [
    "2026-01-25T03:00:00Z", "2026-02-15T07:00:00Z", "2026-03-08T11:00:00Z", "2026-03-29T15:00:00Z",
    "2026-04-19T19:00:00Z", "2026-05-10T23:00:00Z", "2026-05-31T01:00:00Z", "2026-06-21T05:00:00Z",
  ];
  const kinds = ["text", "image", "video", "audio"];
  const tasterRows = kinds.map((kind, index) => ({
    entry_type: "usage", model: "model-" + kind, usage_kind: kind, delta_credits: -1, created_at: spacedTimes[index],
  }));
  const taster = buildYearInReview(tasterRows, 2026);
  assert.equal(taster.totals.modalityCount, 4);
  assert.equal(taster.persona.id, "taster");

  const wideKinds = ["video", "video", "video", "video", "video", "text", "image", "audio"];
  const wideRows = wideKinds.map((kind, index) => ({
    entry_type: "usage", model: "model-" + kind, usage_kind: kind, delta_credits: -1, created_at: spacedTimes[index],
  }));
  const wide = buildYearInReview(wideRows, 2026);
  assert.equal(wide.totals.modalityCount, 4);
  assert.equal(wide.persona.id, "multimedia-maker");

  const manyModels = Array.from({ length: 8 }, (_, index) => ({
    entry_type: "usage", model: "model-" + index, usage_kind: "text", delta_credits: -1, created_at: spacedTimes[index],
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

test("storage-only ledgers get Archivist copy and mixed-event detection", () => {
  const storageRow = (id, createdAt) => ({ id, entry_type: "usage", model: "storage", usage_kind: "storage", delta_credits: -0.25, source: "buckets", metadata: { bucket_id: "b1" }, created_at: createdAt });
  const single = buildYearInReview([storageRow("s1", "2026-02-11T15:00:00Z")], 2026);
  assert.equal(single.totals.requests, 1);
  assert.equal(single.totals.apiRequests, 0);
  assert.equal(single.totals.modelCount, 0);
  assert.equal(single.totals.modalityCount, 0);
  assert.equal(single.persona.id, "archivist");
  assert.equal(single.persona.title, "Archivist");
  assert.equal(single.persona.proof, "0.25 credits went to Buckets storage across 1 usage event.");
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
  assert.equal(multi.persona.id, "archivist");
  assert.equal(multi.persona.proof, "1.00 credits went to Buckets storage across 4 usage events.");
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

  assert.equal(ledgerCoverageNote(2026, 500), "Based on your 500 most recent wallet records. The ledger API returns at most the newest 500 records per view, so older 2026 activity may be missing.");
  assert.equal(ledgerCoverageNote(2026, 720, 220), "Based on your 720 most recent wallet records, including 220 saved in this browser. The ledger API returns at most the newest 500 records per view, so older 2026 activity may be missing.");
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

test("persona catalog has dozens of unique ids and titles", () => {
  assert.ok(PERSONA_RULES.length >= 50, "expected at least 50 persona rules, got " + PERSONA_RULES.length);
  assert.equal(new Set(PERSONA_RULES.map((rule) => rule.id)).size, PERSONA_RULES.length);
  assert.equal(new Set(PERSONA_RULES.map((rule) => rule.title)).size, PERSONA_RULES.length);
});

test("expanded personas are reachable from real ledgers across dozens of profiles", () => {
  const row = (at, opts = {}) => ({
    entry_type: "usage",
    model: opts.model || "m",
    usage_kind: opts.kind || "text",
    delta_credits: -(opts.credits ?? 1),
    source: opts.source,
    units: opts.units ?? null,
    unit_label: opts.unit_label ?? null,
    metadata: opts.metadata ?? null,
    created_at: at.includes("T") ? new Date(at).toISOString() : at + "T00:00:00Z",
  });
  const iso = (s) => new Date(s.includes("T") ? s : s + "T00:00:00Z").toISOString();
  const hours = [3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 1, 4, 8, 10];
  const months = [
    "2026-01-25", "2026-02-15", "2026-03-08", "2026-03-29", "2026-04-19",
    "2026-05-10", "2026-05-31", "2026-06-21", "2026-07-12",
  ];
  const hrs = [3, 7, 11, 15, 19, 23, 1, 5, 10, 14];
  const dateByWeekday = (target, count) => {
    const out = [];
    for (let day = 0; day < 366 && out.length < count; day++) {
      const date = new Date(Date.UTC(2026, 0, 1 + day));
      if (date.getUTCDay() === target) out.push(date.toISOString().slice(0, 10));
    }
    return out;
  };
  const weekdayRows = (counts) => {
    const rows = [];
    let index = 0;
    for (const [weekday, count] of Object.entries(counts)) {
      for (const date of dateByWeekday(Number(weekday), count)) {
        rows.push(row(iso(`${date}T${String(hours[index % hours.length]).padStart(2, "0")}:00:00Z`)));
        index++;
      }
    }
    return rows;
  };
  const atHours = (dates, kinds) => dates.map((date, index) => row(iso(`${date}T${String(hrs[index % hrs.length]).padStart(2, "0")}:00:00Z`), {
    model: "m-" + (index % 3), credits: 1, kind: kinds ? kinds[index] : "text",
  }));
  const sameHour = (hour) => Array.from({ length: 8 }, (_, index) => row(iso(`2026-01-${String(index + 1).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00Z`)));
  const consecutive = (start, count, length) => Array.from({ length: count }, (_, index) => new Date(Date.UTC(2026, 0, start + index)).toISOString().slice(0, 10));
  const burstRows = [];
  for (const [date, count] of [["2026-01-28", 3], ["2026-02-05", 2], ["2026-02-13", 2], ["2026-02-23", 2], ["2026-03-03", 1], ["2026-03-12", 1], ["2026-04-07", 1]]) {
    for (let index = 0; index < count; index++) {
      burstRows.push(row(iso(`${date}T${String(hours[burstRows.length]).padStart(2, "0")}:00:00Z`)));
    }
  }
  const scenarios = [
    ["midnight-oil", sameHour(0)],
    ["night-owl", sameHour(23)],
    ["dawn-patrol", sameHour(5)],
    ["early-bird", sameHour(7)],
    ["midday-machine", sameHour(12)],
    ["afternoon-architect", sameHour(15)],
    ["evening-alchemist", sameHour(19)],
    ["weekend-warrior", weekdayRows({ 6: 6, 0: 6 })],
    ["saturday-tinkerer", weekdayRows({ 6: 5, 1: 2, 2: 2, 3: 1, 4: 1, 5: 1 })],
    ["sunday-dreamer", weekdayRows({ 0: 5, 1: 2, 2: 2, 3: 1, 4: 1, 5: 1 })],
    ["monday-starter", weekdayRows({ 1: 5, 2: 2, 3: 2, 4: 1, 5: 1, 6: 1 })],
    ["friday-shipper", weekdayRows({ 5: 5, 1: 2, 2: 2, 3: 1, 4: 1, 6: 1 })],
    ["midweek-grinder", weekdayRows({ 3: 5, 1: 2, 2: 2, 4: 2, 5: 2, 6: 1, 0: 1 })],
    ["archivist", [row(iso("2026-02-11T15:00:00Z"), { model: "storage", kind: "storage", source: "buckets", credits: 0.25 })]],
    ["shipwright", [row(iso("2026-02-11T15:00:00Z"), { model: "featherless-deployed", kind: "deployment", source: "v1_deploy_fee", credits: 25, units: 1, unit_label: "models" })]],
    ["sparkbox-tinkerer", [row(iso("2026-02-11T15:00:00Z"), { model: "sparkbox/x", kind: "sparkbox", source: "sparkboxes", credits: 2 })]],
    ["volume-veteran", Array.from({ length: 16 }, () => row(iso("2026-02-11T15:00:00Z"), { model: "m", kind: "text", source: "fractional_text", credits: 1, metadata: { request_count: 64 } }))],
    ["token-titan", [row(iso("2026-02-11T15:00:00Z"), { model: "m", kind: "text", credits: 50, units: 2000000, unit_label: "tokens" })]],
    ["platform-nomad", [
      row(iso("2026-02-11T15:00:00Z"), { model: "m", kind: "text", credits: 5 }),
      row(iso("2026-02-11T15:00:00Z"), { model: "storage", kind: "storage", source: "buckets", credits: 2 }),
      row(iso("2026-02-11T15:00:00Z"), { model: "sparkbox/x", kind: "sparkbox", source: "sparkboxes", credits: 2 }),
    ]],
    ["day-one", [row(iso("2026-02-11T15:00:00Z"))]],
    ["quick-dip", [row(iso("2026-02-11T15:00:00Z")), row(iso("2026-02-12T15:00:00Z"))]],
    ["shape-shifter", ["text", "image", "video", "audio", "model3d"].map((kind, index) => row(iso(`2026-07-0${index + 1}T${String(hrs[index]).padStart(2, "0")}:00:00Z`), { model: "m-" + index, kind }))],
    ["visual-storyteller", months.slice(0, 8).map((date, index) => row(iso(`${date}T${String(hrs[index]).padStart(2, "0")}:00:00Z`), { model: "m", kind: index < 5 ? "image" : "video" }))],
    ["sound-and-vision", ["audio", "audio", "audio", "audio", "audio", "image", "image", "video"].map((kind, index) => row(iso(`${months[index]}T${String(hrs[index]).padStart(2, "0")}:00:00Z`), { model: "m", kind }))],
    ["prompt-painter", ["text", "text", "text", "text", "text", "image", "image", "image"].map((kind, index) => row(iso(`${months[index]}T${String(hrs[index]).padStart(2, "0")}:00:00Z`), { model: "m", kind }))],
    ["marathoner", consecutive(1, 14).map((date, index) => row(iso(`${date}T${String(hrs[index % 8]).padStart(2, "0")}:00:00Z`)))],
    ["daily-dabbler", Array.from({ length: 25 }, (_, index) => {
      const date = new Date(Date.UTC(2026, 0, 5 + index * 3)).toISOString().slice(0, 10);
      return row(iso(`${date}T${String(hours[index % hours.length]).padStart(2, "0")}:00:00Z`), { model: "m-" + (index % 3), credits: 1 });
    })],
    ["one-month-wonder", [3, 7, 11, 15, 19, 23].map((hour, index) => row(iso(`2026-07-0${index + 1}T${String(hour).padStart(2, "0")}:00:00Z`)))],
    ["season-specialist", ["2026-01-05T03:00:00Z", "2026-01-20T07:00:00Z", "2026-02-10T11:00:00Z", "2026-02-24T15:00:00Z", "2026-03-10T19:00:00Z", "2026-03-24T23:00:00Z"].map((at) => row(iso(at)))],
    ["summer-surge", ["2026-05-20", "2026-06-01", "2026-06-12", "2026-06-23", "2026-07-04", "2026-07-15", "2026-07-26", "2026-08-06", "2026-08-17", "2026-08-28", "2026-09-10"].map((date, index) => row(iso(`${date}T${String(hours[index]).padStart(2, "0")}:00:00Z`)))],
    ["spring-bloom", ["2026-02-15", "2026-02-26", "2026-03-09", "2026-03-20", "2026-03-31", "2026-04-11", "2026-04-22", "2026-05-03", "2026-05-14", "2026-05-25", "2026-06-05"].map((date, index) => row(iso(`${date}T${String(hours[index]).padStart(2, "0")}:00:00Z`)))],
    ["new-year-sprint", ["2026-01-01", "2026-01-02", "2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09", "2026-02-07", "2026-02-21", "2026-03-15", "2026-03-29", "2026-04-20"].map((date, index) => row(iso(`${date}T${String(hours[index]).padStart(2, "0")}:00:00Z`)))],
    ["late-bloomer", ["2026-09-10", "2026-09-20", "2026-10-05", "2026-10-20", "2026-11-05", "2026-11-20"].map((date, index) => row(iso(`${date}T${String(hrs[index]).padStart(2, "0")}:00:00Z`)))],
    ["burst-mode", burstRows],
    ["year-end-closer", ["2026-11-10", "2026-11-13", "2026-11-16", "2026-11-19", "2026-12-01", "2026-12-04", "2026-12-07", "2026-12-10", "2026-12-13", "2026-12-16"].map((date, index) => row(iso(`${date}T${String(hours[index]).padStart(2, "0")}:00:00Z`)))],
    ["momentum", ["2026-05-10", "2026-05-30", "2026-06-19", "2026-07-09", "2026-07-29", "2026-08-18", "2026-09-07", "2026-10-01", "2026-10-11", "2026-10-21", "2026-11-06"].map((date, index) => row(iso(`${date}T${String(hours[index]).padStart(2, "0")}:00:00Z`)))],
    ["autumn-surge", ["2026-05-02", "2026-05-14", "2026-06-02", "2026-06-16", "2026-07-08", "2026-08-06", "2026-09-05", "2026-09-16", "2026-09-25", "2026-10-09", "2026-10-18"].map((date, index) => row(iso(`${date}T${String(hours[index]).padStart(2, "0")}:00:00Z`)))],
    ["steady-hand", ["2026-01-05", "2026-02-04", "2026-03-06", "2026-04-05", "2026-05-05", "2026-06-04", "2026-07-04", "2026-08-03", "2026-09-02", "2026-10-02", "2026-11-01", "2026-12-01"].map((date, index) => row(iso(`${date}T${String(hours[index]).padStart(2, "0")}:00:00Z`), { model: "m-" + (index % 3), credits: 1 }))],
    ["model-polyglot", months.slice(0, 8).map((date, index) => row(iso(`${date}T${String(hrs[index]).padStart(2, "0")}:00:00Z`), { model: "m-" + [0, 1, 2, 0, 3, 4, 1, 2][index], credits: 1 }))],
    ["dynamic-duo", months.slice(0, 6).map((date, index) => row(iso(`${date}T${String(hrs[index]).padStart(2, "0")}:00:00Z`), { model: index % 2 ? "b" : "a", credits: 1 }))],
    ["soloist", months.slice(0, 7).map((date, index) => row(iso(`${date}T${String(hrs[index]).padStart(2, "0")}:00:00Z`), { model: "solo", credits: 1 }))],
    ["loyalist", ["2026-01-05", "2026-01-14", "2026-01-25", "2026-02-04", "2026-02-16", "2026-02-25", "2026-03-08", "2026-03-18", "2026-03-30", "2026-04-08"].map((date, index) => row(iso(`${date}T${String([3, 5, 7, 9, 11, 13, 15, 17, 19, 21][index]).padStart(2, "0")}:00:00Z`), { model: index === 9 ? "b" : "a", credits: 1 }))],
    ["multi-craft", atHours(["2026-01-25", "2026-02-10", "2026-02-24", "2026-03-06", "2026-03-20", "2026-04-02", "2026-04-15", "2026-05-02", "2026-06-01", "2026-06-15"], ["text", "text", "text", "embedding", "embedding", "embedding", "decision", "decision", "decision", "decision"])],
    ...[["text", "wordsmith"], ["image", "frame-maker"], ["video", "motion-director"], ["audio", "sound-sculptor"], ["model3d", "dimension-smith"], ["embedding", "vector-voyager"], ["decision", "decision-architect"], ["realtime", "live-wire"]].map(([kind, id]) => [id, months.slice(0, 5).map((date, index) => row(iso(`${date}T${String(hrs[index]).padStart(2, "0")}:00:00Z`), { model: "m", kind }))]),
    ["warm-up", months.slice(0, 4).map((date, index) => row(iso(`${date}T${String(hrs[index]).padStart(2, "0")}:00:00Z`), { model: "m-" + (index % 2), kind: index < 2 ? "text" : "image" }))],
    ["first-pick", months.slice(0, 6).map((date, index) => row(iso(`${date}T${String(hrs[index]).padStart(2, "0")}:00:00Z`), { model: index === 5 ? "b" : "a", kind: index % 2 ? "image" : "text", credits: 1 }))],
    ["all-rounder", months.slice(0, 7).map((date, index) => row(iso(`${date}T${String(hrs[index]).padStart(2, "0")}:00:00Z`), { model: "m-" + (index % 3), kind: index < 4 ? "text" : "image", credits: 1 }))],
  ];
  const seen = new Map();
  for (const [expected, rows] of scenarios) {
    const result = buildYearInReview(rows, 2026);
    assert.equal(result.persona.id, expected, "expected " + expected + ", got " + result.persona.id + " (" + result.persona.proof + ")");
    seen.set(result.persona.id, result.persona);
  }
  assert.ok(seen.size >= 50, "expected at least 50 reachable personas, got " + seen.size);
  assert.equal(seen.get("archivist").proof, "0.25 credits went to Buckets storage across 1 usage event.");
  assert.equal(seen.get("token-titan").proof, "2M tokens processed across 1 request.");
  assert.equal(seen.get("loyalist").proof, "a carried 90% of your model spend.");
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

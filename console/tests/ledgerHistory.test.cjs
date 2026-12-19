const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function loadTs(file) {
  const source = fs.readFileSync(file, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const moduleScope = { exports: {} };
  vm.runInNewContext(compiled, {
    exports: moduleScope.exports,
    module: moduleScope,
    require: (id) => { throw new Error("Unexpected require: " + id); },
    Date, Math, Map, Set, Number, String, Array, RegExp, Object, JSON, encodeURIComponent,
    AbortController, AbortSignal, DOMException,
  });
  return moduleScope.exports;
}

const ledgerHistory = loadTs(path.join(__dirname, "../src/lib/ledgerHistory.ts"));
const {
  mergeLedgerEntries,
  pruneSavedLedger,
  extraLedgerRows,
  parseSavedLedger,
  savedLedgerStorageKey,
  readSavedLedger,
  writeSavedLedger,
  fetchLedgerHistory,
} = ledgerHistory;

test("mergeLedgerEntries keeps the newest copy and drops duplicate ids", () => {
  const newest = [
    { id: "b", entry_type: "usage", created_at: "2026-02-02T00:00:00Z", delta_credits: -2 },
    { id: "a", entry_type: "usage", created_at: "2026-02-01T00:00:00Z", delta_credits: -1 },
  ];
  const older = [
    { id: "a", entry_type: "usage", created_at: "2026-02-01T00:00:00Z", delta_credits: -1, stale: true },
    { id: "c", entry_type: "usage", created_at: "2026-01-01T00:00:00Z", delta_credits: -0.5 },
  ];
  const merged = Array.from(mergeLedgerEntries(newest, older));
  assert.deepEqual(merged.map((entry) => entry.id), ["b", "a", "c"]);
  assert.equal(merged[1].stale, undefined);
});

test("mergeLedgerEntries fingerprints rows without ids and keeps distinct repeats", () => {
  const row = { entry_type: "usage", created_at: "2026-02-01T00:00:00Z", delta_credits: -1 };
  const merged = mergeLedgerEntries([row, { ...row }], [row]);
  assert.equal(merged.length, 2);
});

test("pruneSavedLedger keeps newest rows and respects row and size caps", () => {
  const rows = [
    { id: "old", created_at: "2026-01-01T00:00:00Z", note: "x".repeat(40) },
    { id: "new", created_at: "2026-03-01T00:00:00Z", note: "x".repeat(40) },
    { id: "mid", created_at: "2026-02-01T00:00:00Z", note: "x".repeat(40) },
  ];
  const byRows = Array.from(pruneSavedLedger(rows, 2, 10_000));
  assert.deepEqual(byRows.map((entry) => entry.id), ["new", "mid"]);
  const oneSize = JSON.stringify(rows[1]).length + 1;
  const byChars = Array.from(pruneSavedLedger(rows, 10, 2 + oneSize * 2 + 1));
  assert.deepEqual(byChars.map((entry) => entry.id), ["new", "mid"]);
  const tiny = Array.from(pruneSavedLedger(rows, 10, 1));
  assert.deepEqual(tiny.map((entry) => entry.id), ["new"]);
});

test("extraLedgerRows counts saved rows and saved history parsing is defensive", () => {
  const fresh = [{ id: "a" }, { id: "b" }];
  const merged = mergeLedgerEntries(fresh, [{ id: "c" }]);
  assert.equal(extraLedgerRows(merged, fresh), 1);
  assert.equal(extraLedgerRows(fresh, fresh), 0);
  assert.deepEqual(Array.from(parseSavedLedger(null)), []);
  assert.deepEqual(Array.from(parseSavedLedger("not json")), []);
  const parsed = Array.from(parseSavedLedger(JSON.stringify([{ id: "a" }, null, "bad"])));
  assert.deepEqual(parsed.map((entry) => entry.id), ["a"]);
  assert.equal(savedLedgerStorageKey("user/1"), "inferenceport.yearInReview.ledger.v1:user%2F1");
});

test("fetchLedgerHistory pages a cursor backend until next_cursor is null", async () => {
  const calls = [];
  const first = [{ id: "p1", entry_type: "usage", created_at: "2026-03-01T00:00:00Z" }];
  const second = [
    { id: "p2", entry_type: "usage", created_at: "2026-02-01T00:00:00Z" },
    { id: "p1", entry_type: "usage", created_at: "2026-03-01T00:00:00Z" },
  ];
  const fakeFetch = async (url, init) => {
    calls.push(String(url));
    assert.equal(init.headers.Authorization, "Bearer tok");
    if (!String(url).includes("cursor=")) {
      return { ok: true, status: 200, json: async () => ({ entries: first, next_cursor: "abc+/=" }) };
    }
    return { ok: true, status: 200, json: async () => ({ entries: second, next_cursor: null }) };
  };
  const result = await fetchLedgerHistory("https://api.test", "tok", new AbortController().signal, fakeFetch);
  assert.equal(calls.length, 2);
  assert.equal(calls[0], "https://api.test/v1/credits/ledger?limit=500");
  assert.equal(calls[1], "https://api.test/v1/credits/ledger?limit=500&cursor=abc%2B%2F%3D");
  assert.deepEqual(Array.from(result.rows).map((entry) => entry.id), ["p1", "p2"]);
  assert.equal(result.coverage, "complete");
});

test("fetchLedgerHistory recovers model rows from the legacy two-view backend", async () => {
  const mainRows = Array.from({ length: 500 }, (_, index) => ({
    id: "row-" + index,
    entry_type: "usage",
    model: "storage",
    created_at: new Date(Date.UTC(2026, 0, 1, 0, 0, 500 - index)).toISOString(),
  }));
  const modelRow = { id: "model-1", entry_type: "usage", model: "openai/gpt", created_at: "2025-12-31T00:00:00Z" };
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes("/ledger/models")) {
      return { ok: true, status: 200, json: async () => ({ entries: [modelRow] }) };
    }
    return { ok: true, status: 200, json: async () => ({ entries: mainRows }) };
  };
  const result = await fetchLedgerHistory("https://api.test", "tok", new AbortController().signal, fakeFetch);
  assert.equal(calls.length, 2);
  assert.equal(calls[1], "https://api.test/v1/credits/ledger/models?limit=500");
  assert.equal(result.rows.length, 501);
  assert.equal(result.rows[500].id, "model-1");
  assert.equal(result.coverage, "legacy");
});

test("fetchLedgerHistory treats a short legacy page as complete and caps runaway pages", async () => {
  const shortCalls = [];
  const shortFetch = async (url) => {
    shortCalls.push(String(url));
    return { ok: true, status: 200, json: async () => ({ entries: [{ id: "a", entry_type: "usage" }] }) };
  };
  const short = await fetchLedgerHistory("https://api.test", "tok", new AbortController().signal, shortFetch);
  assert.equal(shortCalls.length, 1);
  assert.equal(short.coverage, "complete");

  let page = 0;
  const cappedFetch = async () => {
    const current = page++;
    return { ok: true, status: 200, json: async () => ({ entries: [{ id: "row-" + current, entry_type: "usage" }], next_cursor: "c" + current }) };
  };
  const capped = await fetchLedgerHistory("https://api.test", "tok", new AbortController().signal, cappedFetch, 2);
  assert.equal(page, 2);
  assert.equal(capped.rows.length, 2);
  assert.equal(capped.coverage, "capped");
});

test("saved ledger helpers round-trip per user and tolerate unavailable storage", () => {
  const map = new Map();
  const storage = {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, value); },
  };
  writeSavedLedger(storage, "u1", [
    { id: "old", created_at: "2026-01-01T00:00:00Z" },
    { id: "new", created_at: "2026-02-01T00:00:00Z" },
  ]);
  assert.deepEqual(Array.from(readSavedLedger(storage, "u1")).map((entry) => entry.id), ["new", "old"]);
  assert.deepEqual(Array.from(readSavedLedger(storage, "u2")), []);
  assert.deepEqual(Array.from(readSavedLedger(null, "u1")), []);
  const broken = {
    getItem: () => { throw new Error("blocked"); },
    setItem: () => { throw new Error("full"); },
  };
  assert.deepEqual(Array.from(readSavedLedger(broken, "u1")), []);
  writeSavedLedger(broken, "u1", Array.from(readSavedLedger(storage, "u1")));
  writeSavedLedger(storage, "", Array.from(readSavedLedger(storage, "u1")));
});

test("fetchLedgerHistory stops at the year cutoff and reports progress", async () => {
  const page1 = [{ id: "a", entry_type: "usage", created_at: "2026-06-01T00:00:00Z" }];
  const page2 = [
    { id: "b", entry_type: "usage", created_at: "2026-02-01T00:00:00Z" },
    { id: "c", entry_type: "usage", created_at: "2025-12-31T00:00:00Z" },
  ];
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(String(url));
    if (!String(url).includes("cursor=")) {
      return { ok: true, status: 200, json: async () => ({ entries: page1, next_cursor: "p2" }) };
    }
    return { ok: true, status: 200, json: async () => ({ entries: page2, next_cursor: "p3" }) };
  };
  const progress = [];
  const result = await fetchLedgerHistory("https://api.test", "tok", new AbortController().signal, fakeFetch, 50, {
    sinceMs: Date.UTC(2026, 0, 1),
    onProgress: (rows) => progress.push(rows),
  });
  assert.equal(calls.length, 2);
  assert.deepEqual(progress, [1, 3]);
  assert.equal(result.coverage, "complete");
  assert.deepEqual(Array.from(result.rows).map((entry) => entry.id), ["a", "b", "c"]);
});

test("fetchLedgerHistory keeps paging past an unordered page before the cutoff", async () => {
  const page1 = [{ id: "a", entry_type: "usage", created_at: "2026-06-01T00:00:00Z" }];
  const page2 = [
    { id: "b", entry_type: "usage", created_at: "2025-12-31T00:00:00Z" },
    { id: "c", entry_type: "usage", created_at: "2026-01-05T00:00:00Z" },
  ];
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(String(url));
    if (!String(url).includes("cursor=")) {
      return { ok: true, status: 200, json: async () => ({ entries: page1, next_cursor: "p2" }) };
    }
    if (calls.length === 2) {
      return { ok: true, status: 200, json: async () => ({ entries: page2, next_cursor: "p3" }) };
    }
    return { ok: true, status: 200, json: async () => ({ entries: [], next_cursor: null }) };
  };
  const result = await fetchLedgerHistory("https://api.test", "tok", new AbortController().signal, fakeFetch, 50, {
    sinceMs: Date.UTC(2026, 0, 1),
  });
  assert.equal(calls.length, 3);
  assert.equal(result.coverage, "complete");
  assert.equal(result.rows.length, 3);
});

test("fetchLedgerHistory waits and retries when the ledger rate-limits", async () => {
  let calls = 0;
  const sleeps = [];
  const fakeFetch = async () => {
    calls++;
    if (calls === 1) {
      return { ok: false, status: 429, headers: { get: (name) => (name.toLowerCase() === "retry-after" ? "2" : null) }, json: async () => ({}) };
    }
    return { ok: true, status: 200, json: async () => ({ entries: [{ id: "a", entry_type: "usage" }], next_cursor: null }) };
  };
  const result = await fetchLedgerHistory("https://api.test", "tok", new AbortController().signal, fakeFetch, 50, {
    now: () => 1_000,
    sleep: async (ms) => { sleeps.push(ms); },
  });
  assert.equal(calls, 2);
  assert.deepEqual(sleeps, [2000]);
  assert.equal(result.coverage, "complete");
  assert.equal(result.rows.length, 1);
});

test("fetchLedgerHistory paces deep history under the ledger read limit", async () => {
  let page = 0;
  const fakeFetch = async () => {
    const current = page++;
    return { ok: true, status: 200, json: async () => ({ entries: [{ id: "row-" + current, entry_type: "usage" }], next_cursor: "c" + (current + 1) }) };
  };
  let clock = 0;
  const sleeps = [];
  const result = await fetchLedgerHistory("https://api.test", "tok", new AbortController().signal, fakeFetch, 50, {
    now: () => clock,
    sleep: async (ms) => { clock += ms; sleeps.push(ms); },
  });
  assert.equal(result.rows.length, 50);
  assert.equal(result.coverage, "capped");
  assert.equal(sleeps.length, 1);
  assert.equal(sleeps[0], 60_250);
});

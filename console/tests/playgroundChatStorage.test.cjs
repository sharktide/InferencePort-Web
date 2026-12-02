const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../src/lib/playgroundChatStorage.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const moduleContext = { exports: {} };
vm.runInNewContext(compiled, { exports: moduleContext.exports, module: moduleContext });
const {
  MAX_THREADS,
  LEGACY_STORE_KEY,
  scopeKey,
  loadThreads,
  loadThreadsState,
  saveThreads,
  clearThreads,
  hasLegacyHistory,
  importLegacyThreads,
  deleteLegacyHistory,
  mergeThreadLists,
  parseStoredRecord,
  rememberAccount,
  legacyImportEligible,
} = moduleContext.exports;

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

function failingStorage(error) {
  return {
    getItem: () => { throw error; },
    setItem: () => { throw error; },
    removeItem: () => { throw error; },
  };
}

const quotaError = Object.assign(new Error("quota"), { name: "QuotaExceededError" });
const deniedError = Object.assign(new Error("denied"), { name: "SecurityError" });

const message = (id, extra = {}) => ({ id, role: "user", content: `say ${id}`, ...extra });
const thread = (id, extra = {}) => ({
  id,
  title: `Thread ${id}`,
  updatedAt: 1000,
  model: "model-a",
  system: "",
  messages: [message(`m-${id}`)],
  ...extra,
});

test("history is stored per account and never shared", () => {
  const store = memoryStorage();
  assert.equal(saveThreads("user-a", [thread("a")], store).ok, true);
  assert.equal(loadThreads("user-a", store).length, 1);
  assert.equal(loadThreads("user-b", store).length, 0);
  assert.ok(store.getItem(scopeKey("user-a")));
  assert.equal(store.getItem(scopeKey("user-b")), null);
});

test("reloading the same account keeps its history", () => {
  const store = memoryStorage();
  saveThreads("user-a", [thread("a")], store);
  const first = loadThreads("user-a", store);
  const again = loadThreads("user-a", store);
  assert.equal(again.map((t) => t.id).join(","), "a");
  assert.equal(first[0].messages[0].content, "say m-a");
});

test("an identity is required before any key is written", () => {
  const store = memoryStorage();
  for (const bad of [null, undefined, "", "   "]) {
    assert.equal(saveThreads(bad, [thread("a")], store).ok, false);
    assert.equal(loadThreads(bad, store).length, 0);
    assert.equal(clearThreads(bad, store).ok, false);
  }
  assert.equal(store.map.size, 0);
});

test("image data URLs are never persisted; counts and interrupted streams are", () => {
  const store = memoryStorage();
  saveThreads("user-a", [
    thread("a", {
      messages: [
        { id: "m1", role: "user", content: "look", images: ["data:image/png;base64,QUJD"] },
        { id: "m2", role: "assistant", content: "partial", status: "streaming" },
      ],
    }),
  ], store);

  const raw = store.getItem(scopeKey("user-a"));
  assert.equal(raw.includes("base64"), false);

  const [loaded] = loadThreads("user-a", store);
  assert.equal(loaded.messages[0].images, undefined);
  assert.equal(loaded.messages[0].imageCount, 1);
  assert.equal(loaded.messages[1].status, "stopped");
});

test("newest threads are kept within MAX_THREADS and empty threads are dropped", () => {
  const store = memoryStorage();
  const many = Array.from({ length: MAX_THREADS + 5 }, (_, i) => thread(`t${i}`, { updatedAt: i }));
  many.push(thread("empty", { updatedAt: 9999, messages: [] }));
  saveThreads("user-a", many, store);

  const loaded = loadThreads("user-a", store);
  assert.equal(loaded.length, MAX_THREADS);
  assert.equal(loaded[0].id, `t${MAX_THREADS + 4}`);
  assert.equal(loaded.some((t) => t.id === "empty"), false);
});

test("malformed records are ignored without throwing", () => {
  const store = memoryStorage();
  store.setItem(scopeKey("user-a"), "{not json");
  assert.equal(loadThreads("user-a", store).length, 0);

  store.setItem(scopeKey("user-a"), JSON.stringify({
    threads: [
      null,
      { id: 7 },
      { id: "ok", title: "kept", updatedAt: 5, messages: [{ id: "m", role: "assistant", content: "hi" }, { id: "x", role: "system", content: "drop" }] },
      { id: "bad-messages", title: "nope", updatedAt: 6, messages: "not an array" },
    ],
  }));
  const loaded = loadThreads("user-a", store);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].id, "ok");
  assert.equal(loaded[0].messages.length, 1);
});

test("blocked or full storage is reported instead of thrown", () => {
  assert.equal(loadThreads("user-a", failingStorage(deniedError)).length, 0);

  const quota = saveThreads("user-a", [thread("a")], failingStorage(quotaError));
  assert.equal(quota.ok, false);
  assert.equal(quota.failure, "quota");

  const blocked = saveThreads("user-a", [thread("a")], failingStorage(deniedError));
  assert.equal(blocked.ok, false);
  assert.equal(blocked.failure, "blocked");

  assert.equal(clearThreads("user-a", failingStorage(deniedError)).ok, false);
  assert.equal(hasLegacyHistory(failingStorage(deniedError)), false);
});

test("legacy history is preserved, never imported automatically and still recoverable", () => {
  const store = memoryStorage({ [LEGACY_STORE_KEY]: JSON.stringify({ threads: [thread("old")] }) });

  assert.equal(hasLegacyHistory(store), true);
  assert.equal(loadThreads("user-a", store).length, 0);
  assert.equal(hasLegacyHistory(store), true);

  saveThreads("user-a", [thread("new")], store);
  assert.equal(hasLegacyHistory(store), true);

  const result = importLegacyThreads("user-a", store);
  assert.equal(result.ok, true);
  assert.equal(result.imported, 1);
  assert.equal(hasLegacyHistory(store), false);
  assert.equal(loadThreads("user-a", store).map((t) => t.id).sort().join(","), "new,old");
});

test("a failed import keeps the ownerless copy untouched", () => {
  const store = memoryStorage({ [LEGACY_STORE_KEY]: JSON.stringify({ threads: [thread("old")] }) });
  store.setItem = () => { throw quotaError; };

  const result = importLegacyThreads("user-a", store);
  assert.equal(result.ok, false);
  assert.equal(result.failure, "quota");
  assert.equal(result.imported, 0);
  assert.equal(hasLegacyHistory(store), true);
});

test("legacy ids already present in the account are not duplicated", () => {
  const store = memoryStorage({ [LEGACY_STORE_KEY]: JSON.stringify({ threads: [thread("same"), thread("only-legacy")] }) });
  saveThreads("user-a", [thread("same")], store);

  const result = importLegacyThreads("user-a", store);
  assert.equal(result.imported, 1);
  assert.equal(loadThreads("user-a", store).map((t) => t.id).sort().join(","), "only-legacy,same");
});

test("explicit deletion removes only the ownerless legacy data", () => {
  const store = memoryStorage({ [LEGACY_STORE_KEY]: JSON.stringify({ threads: [thread("old")] }) });
  saveThreads("user-a", [thread("a")], store);

  assert.equal(deleteLegacyHistory(store).ok, true);
  assert.equal(hasLegacyHistory(store), false);
  assert.equal(loadThreads("user-a", store).length, 1);
});

test("clearing history deletes one account and leaves the others alone", () => {
  const store = memoryStorage();
  saveThreads("user-a", [thread("a")], store);
  saveThreads("user-b", [thread("b")], store);

  assert.equal(clearThreads("user-a", store).ok, true);
  assert.equal(store.getItem(scopeKey("user-a")), null);
  assert.equal(loadThreads("user-a", store).length, 0);
  assert.equal(loadThreads("user-b", store).map((t) => t.id).join(","), "b");
});

/* ---------- Cross-tab reconciliation ---------- */

test("a stale tab merges instead of replacing newer stored chats", () => {
  const store = memoryStorage();
  saveThreads("user-a", [thread("a1")], store);
  const staleTab = loadThreads("user-a", store); /* this tab hydrated before the other wrote */
  saveThreads("user-a", [thread("b1")], store); /* another tab saves its own work */
  const result = saveThreads("user-a", staleTab, store); /* the stale tab writes its snapshot */
  assert.equal(result.ok, true);
  assert.equal(loadThreads("user-a", store).map((t) => t.id).sort().join(","), "a1,b1");
});

test("a deletion survives another tab saving the deleted thread back", () => {
  const store = memoryStorage();
  saveThreads("user-a", [thread("keep"), thread("gone")], store);
  saveThreads("user-a", [thread("keep")], store, ["gone"]); /* deliberate deletion here */
  assert.equal(loadThreads("user-a", store).map((t) => t.id).join(","), "keep");

  /* A tab that never saw the deletion writes its older snapshot; the thread must stay gone. */
  saveThreads("user-a", [thread("keep"), thread("gone")], store);
  assert.equal(loadThreads("user-a", store).map((t) => t.id).join(","), "keep");
});

test("a thread re-created after its deletion is not killed by the old tombstone", () => {
  const store = memoryStorage();
  saveThreads("user-a", [thread("x")], store);
  saveThreads("user-a", [], store, ["x"]);
  saveThreads("user-a", [thread("x", { updatedAt: Date.now() + 1000 })], store);
  assert.equal(loadThreads("user-a", store).map((t) => t.id).join(","), "x");
});

test("merge keeps the newest copy of a thread and applies deletions", () => {
  const local = [thread("x", { updatedAt: 10, title: "old" })];
  const remote = [thread("x", { updatedAt: 20, title: "new" }), thread("y", { updatedAt: 5 })];
  assert.equal(mergeThreadLists(local, remote).map((t) => t.title).sort().join(","), "Thread y,new");
  assert.equal(mergeThreadLists(remote, local, { x: 30 }).map((t) => t.id).join(","), "y");
  assert.equal(mergeThreadLists(remote, local, { x: 15 }).map((t) => t.id).sort().join(","), "x,y");
});

test("older account records without tombstones still load", () => {
  const store = memoryStorage();
  store.setItem(scopeKey("user-a"), JSON.stringify({ version: 2, threads: [thread("a")] }));
  const record = parseStoredRecord(store.getItem(scopeKey("user-a")));
  assert.deepEqual(record.threads.map((t) => t.id).join(","), "a");
  assert.equal(Object.keys(record.deleted).length, 0);
});

/* ---------- Unreadable records are never overwritten ---------- */

test("a failed read is reported and nothing is written", () => {
  const writes = [];
  const store = {
    getItem: () => { throw deniedError; },
    setItem: (key) => writes.push(key),
    removeItem: () => {},
  };
  assert.equal(loadThreadsState("user-a", store).ok, false);
  assert.equal(loadThreadsState("user-a", store).threads.length, 0);
  assert.equal(loadThreads("user-a", store).length, 0);

  const saved = saveThreads("user-a", [thread("a")], store);
  assert.equal(saved.ok, false);
  assert.equal(writes.length, 0);
});

test("a readable empty account is distinguishable from a failed read", () => {
  const store = memoryStorage();
  const state = loadThreadsState("user-a", store);
  assert.equal(state.ok, true);
  assert.equal(state.threads.length, 0);
});

/* ---------- Legacy import: overflow, cleanup, ownership, claim ---------- */

test("import keeps legacy threads that do not fit within the cap", () => {
  const store = memoryStorage();
  const full = Array.from({ length: MAX_THREADS }, (_, i) => thread(`acct${i}`, { updatedAt: 5000 + i }));
  saveThreads("user-a", full, store);
  const orphans = Array.from({ length: 5 }, (_, i) => thread(`old${i}`, { updatedAt: i }));
  store.setItem(LEGACY_STORE_KEY, JSON.stringify({ threads: orphans }));

  const result = importLegacyThreads("user-a", store);
  assert.equal(result.ok, true);
  assert.equal(result.imported, 0);
  assert.equal(result.remaining, 5);
  assert.equal(hasLegacyHistory(store), true);
  assert.deepEqual(
    JSON.parse(store.getItem(LEGACY_STORE_KEY)).threads.map((t) => t.id).sort(),
    ["old0", "old1", "old2", "old3", "old4"],
  );
  assert.equal(loadThreads("user-a", store).length, MAX_THREADS);
});

test("import reports a legacy copy it could not remove", () => {
  const store = memoryStorage({ [LEGACY_STORE_KEY]: JSON.stringify({ threads: [thread("old")] }) });
  const remove = store.removeItem;
  store.removeItem = (key) => {
    if (key === LEGACY_STORE_KEY) throw deniedError;
    remove(key);
  };

  const result = importLegacyThreads("user-a", store);
  assert.equal(result.ok, false);
  assert.equal(result.imported, 1);
  assert.equal(result.failure, "blocked");
  assert.equal(hasLegacyHistory(store), true);
  assert.equal(loadThreads("user-a", store).length, 1);
});

test("an ownerless copy cannot be claimed while another tab holds the claim", () => {
  const store = memoryStorage({ [LEGACY_STORE_KEY]: JSON.stringify({ threads: [thread("old")] }) });
  store.setItem("playground-chats-v1:claim", JSON.stringify({ accountId: "user-z", at: Date.now() }));

  const result = importLegacyThreads("user-a", store);
  assert.equal(result.ok, false);
  assert.equal(result.refused, "claim");
  assert.equal(hasLegacyHistory(store), true);
  assert.equal(loadThreads("user-a", store).length, 0);
});

test("a second account on this browser cannot claim ownerless history", () => {
  const store = memoryStorage({ [LEGACY_STORE_KEY]: JSON.stringify({ threads: [thread("old")] }) });
  rememberAccount("user-a", store);
  rememberAccount("user-b", store);

  assert.equal(legacyImportEligible("user-b", store).eligible, false);
  assert.equal(legacyImportEligible("user-b", store).reason, "multiple-accounts");

  const result = importLegacyThreads("user-b", store);
  assert.equal(result.ok, false);
  assert.equal(result.refused, "ownership");
  assert.equal(hasLegacyHistory(store), true);
  assert.equal(loadThreads("user-b", store).length, 0);
});

test("the only account on this browser may recover the ownerless copy", () => {
  const store = memoryStorage({ [LEGACY_STORE_KEY]: JSON.stringify({ threads: [thread("old")] }) });
  rememberAccount("user-a", store);
  assert.equal(legacyImportEligible("user-a", store).eligible, true);

  const result = importLegacyThreads("user-a", store);
  assert.equal(result.ok, true);
  assert.equal(result.imported, 1);
  assert.equal(result.remaining, 0);
  assert.equal(hasLegacyHistory(store), false);
});

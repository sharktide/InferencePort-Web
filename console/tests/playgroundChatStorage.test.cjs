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
  saveThreads,
  clearThreads,
  hasLegacyHistory,
  importLegacyThreads,
  deleteLegacyHistory,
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

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../src/components/console/playground/api.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;

let fetchImpl = null;
const moduleContext = { exports: {} };
vm.runInNewContext(compiled, {
  exports: moduleContext.exports,
  module: moduleContext,
  fetch: (...args) => fetchImpl(...args),
  JSON,
  Error,
});
const { apiJson } = moduleContext.exports;

const headersOf = (values = {}) => ({
  get: (key) => values[String(key).toLowerCase()] ?? null,
});
const okJson = (value, status = 200, headers = {}) => ({
  ok: true,
  status,
  headers: headersOf(headers),
  text: async () => JSON.stringify(value),
});
const textual = (text, status) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: headersOf(),
  text: async () => text,
});
const abortError = () => Object.assign(new Error("The operation was aborted."), { name: "AbortError" });

test("forwards init.signal when no explicit signal is passed", async () => {
  let seen = null;
  fetchImpl = async (_url, init) => { seen = init; return okJson({ ok: true }); };
  const controller = new AbortController();
  await apiJson({ apiBase: "https://api.test" }, "/v1/me", {
    method: "POST",
    headers: { "X-Test": "1" },
    body: "payload",
    signal: controller.signal,
  });
  assert.equal(seen.signal, controller.signal);
  assert.equal(seen.method, "POST");
  assert.equal(seen.body, "payload");
  assert.equal(seen.headers["X-Test"], "1");
});

test("an explicit signal overrides init.signal", async () => {
  let seen = null;
  fetchImpl = async (_url, init) => { seen = init; return okJson({ ok: true }); };
  const initController = new AbortController();
  const explicit = new AbortController();
  await apiJson({ apiBase: "https://api.test" }, "/v1/me", { signal: initController.signal }, explicit.signal);
  assert.equal(seen.signal, explicit.signal);
});

test("an omitted signal stays absent instead of becoming undefined-overridden", async () => {
  let seen = { signal: "not-called" };
  fetchImpl = async (_url, init) => { seen = init; return okJson({ ok: true }); };
  await apiJson({ apiBase: "https://api.test" }, "/v1/me", { method: "GET" });
  assert.equal(seen.signal, undefined);
});

test("returns parsed JSON and the response headers", async () => {
  const headers = headersOf({ "x-payg-units": "5" });
  fetchImpl = async () => ({ ok: true, status: 200, headers, text: async () => '{"value":42}' });
  const out = await apiJson({ apiBase: "https://api.test" }, "/v1/me");
  assert.equal(out.data.value, 42);
  assert.equal(out.headers, headers);
});

test("rejects malformed JSON on a successful response", async () => {
  fetchImpl = async () => textual("{not json", 200);
  await assert.rejects(apiJson({ apiBase: "https://api.test" }, "/v1/me"), /malformed JSON response/);
});

test("rejects an empty body on an ambiguous 200", async () => {
  fetchImpl = async () => textual("", 200);
  await assert.rejects(apiJson({ apiBase: "https://api.test" }, "/v1/me"), /empty response/);
});

test("204 and 205 are explicit empty successes", async () => {
  for (const status of [204, 205]) {
    fetchImpl = async () => textual("", status);
    const out = await apiJson({ apiBase: "https://api.test" }, "/v1/me");
    assert.equal(out.data, null);
  }
});

test("uses JSON error detail from a failed response", async () => {
  fetchImpl = async () => textual(JSON.stringify({ detail: "Insufficient credits" }), 402);
  await assert.rejects(apiJson({ apiBase: "https://api.test" }, "/v1/text"), /Insufficient credits/);
});

test("falls back to bounded plain text with the HTTP status", async () => {
  fetchImpl = async () => textual("Upstream unavailable", 503);
  await assert.rejects(apiJson({ apiBase: "https://api.test" }, "/v1/text"), /Upstream unavailable/);

  fetchImpl = async () => textual("", 500);
  await assert.rejects(apiJson({ apiBase: "https://api.test" }, "/v1/text"), /HTTP 500/);

  fetchImpl = async () => textual("x".repeat(5000), 500);
  await assert.rejects(apiJson({ apiBase: "https://api.test" }, "/v1/text"), (error) => error.message.length === 500);
});

test("AbortError before the response is rethrown, not wrapped", async () => {
  fetchImpl = async () => { throw abortError(); };
  await assert.rejects(apiJson({ apiBase: "https://api.test" }, "/v1/me"), (error) => error.name === "AbortError");
});

test("AbortError while reading the body is rethrown, not wrapped", async () => {
  fetchImpl = async () => ({ ok: true, status: 200, headers: headersOf(), text: async () => { throw abortError(); } });
  await assert.rejects(apiJson({ apiBase: "https://api.test" }, "/v1/me"), (error) => error.name === "AbortError");
});

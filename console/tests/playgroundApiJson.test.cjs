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
const { apiJson, assertOk } = moduleContext.exports;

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

test("an omitted signal stays absent instead of becoming an own undefined property", async () => {
  let seen = null;
  fetchImpl = async (_url, init) => { seen = init; return okJson({ ok: true }); };
  await apiJson({ apiBase: "https://api.test" }, "/v1/me", { method: "GET" });
  assert.equal(Object.prototype.hasOwnProperty.call(seen, "signal"), false);
});

test("an explicit undefined signal is treated as omitted", async () => {
  let seen = null;
  fetchImpl = async (_url, init) => { seen = init; return okJson({ ok: true }); };
  await apiJson({ apiBase: "https://api.test" }, "/v1/me", { method: "GET", signal: undefined });
  assert.equal(Object.prototype.hasOwnProperty.call(seen, "signal"), false);
});

test("returns parsed JSON and the response headers", async () => {
  const headers = headersOf({ "x-payg-units": "5" });
  fetchImpl = async () => ({ ok: true, status: 200, headers, text: async () => '{"value":42}' });
  const out = await apiJson({ apiBase: "https://api.test" }, "/v1/me");
  assert.equal(out.data.value, 42);
  assert.equal(out.headers, headers);
  /* The caller-facing result shape stays `{data, headers}`; no status is added. */
  assert.deepEqual(Object.keys(out).sort(), ["data", "headers"]);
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
    /* An empty success keeps the documented result shape; callers reject `data: null`. */
    assert.deepEqual(Object.keys(out).sort(), ["data", "headers"]);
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

test("blank error bodies fall back to the HTTP status", async () => {
  const blanks = [
    "   ",
    "\n\t",
    "{}",
    JSON.stringify({ detail: "" }),
    JSON.stringify({ detail: "   " }),
    JSON.stringify({ error: { message: "  " } }),
    JSON.stringify({ detail: [""] }),
  ];
  for (const body of blanks) {
    fetchImpl = async () => textual(body, 400);
    await assert.rejects(apiJson({ apiBase: "https://api.test" }, "/v1/text"), /HTTP 400/);
  }
});

test("structured error bodies still surface their content", async () => {
  fetchImpl = async () => textual(JSON.stringify({ detail: { code: "rate_limited", retry_after: 30 } }), 429);
  await assert.rejects(apiJson({ apiBase: "https://api.test" }, "/v1/text"), /rate_limited/);

  fetchImpl = async () => textual(JSON.stringify({ detail: [{ loc: ["body", "model"], msg: "field required" }] }), 422);
  await assert.rejects(apiJson({ apiBase: "https://api.test" }, "/v1/text"), /field required/);
});

test("a failed error-body read keeps the HTTP status", async () => {
  fetchImpl = async () => ({
    ok: false,
    status: 502,
    headers: headersOf(),
    text: async () => { throw new Error("socket hang up"); },
  });
  await assert.rejects(apiJson({ apiBase: "https://api.test" }, "/v1/text"), /HTTP 502/);
});

test("a failed body read on a success response is reported with the status", async () => {
  fetchImpl = async () => ({
    ok: true,
    status: 200,
    headers: headersOf(),
    text: async () => { throw new Error("socket hang up"); },
  });
  await assert.rejects(
    apiJson({ apiBase: "https://api.test" }, "/v1/me"),
    /HTTP 200: the server returned an unreadable response/,
  );
});

test("AbortError while reading a failed response body still propagates", async () => {
  fetchImpl = async () => ({
    ok: false,
    status: 500,
    headers: headersOf(),
    text: async () => { throw abortError(); },
  });
  await assert.rejects(apiJson({ apiBase: "https://api.test" }, "/v1/text"), (error) => error.name === "AbortError");
});

/* assertOk belongs to callers outside this change, so its wording must not drift. */
const responseOf = (status, text) => ({ ok: status >= 200 && status < 300, status, text: async () => text });

test("assertOk passes an ok response through untouched", async () => {
  const response = responseOf(200, "{}");
  assert.equal(await assertOk(response), response);
});

test("assertOk keeps its previous error wording for blank and padded bodies", async () => {
  await assert.rejects(assertOk(responseOf(400, "   ")), (error) => error.message === "   ");
  await assert.rejects(assertOk(responseOf(400, JSON.stringify({ detail: "" }))), (error) => error.message === "");
  await assert.rejects(assertOk(responseOf(400, JSON.stringify({ detail: "  padded  " }))), (error) => error.message === "  padded  ");
  await assert.rejects(assertOk(responseOf(500, "")), (error) => error.message === "HTTP 500");
  /* A list-shaped detail was already rendered as JSON text before this change. */
  await assert.rejects(
    assertOk(responseOf(422, JSON.stringify({ detail: [{ loc: ["body"], msg: "field required" }] }))),
    (error) => error.message === '[{"loc":["body"],"msg":"field required"}]',
  );
});

test("assertOk bounds plain text and reads nested messages", async () => {
  await assert.rejects(assertOk(responseOf(503, "x".repeat(5000))), (error) => error.message.length === 500);
  await assert.rejects(
    assertOk(responseOf(502, JSON.stringify({ error: { message: "upstream down" } }))),
    (error) => error.message === "upstream down",
  );
});

test("validation messages name the field", async () => {
  const say = async (loc, message) => {
    fetchImpl = async () => textual(JSON.stringify({ detail: [{ loc, msg: "Field required" }] }), 422);
    await assert.rejects(apiJson({ apiBase: "https://api.test" }, "/v1/text"), (error) => error.message === message);
  };
  await say(["body", "messages", 0, "content"], "messages[0].content: Field required");
  await say(["query", "limit"], "limit: Field required");
  for (const loc of [undefined, null, "body", ["body"], [], [{}]]) await say(loc, "Field required");
});

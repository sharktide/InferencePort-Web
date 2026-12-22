const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../src/lib/batchWorkspace.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const exportsObj = {};
vm.runInNewContext(compiled, { exports: exportsObj, module: { exports: exportsObj }, URL, Headers });
const { batchRequestInit, batchWorkspaceKey, canSpendBatchCredits } = exportsObj;
const base = "https://api.inferenceport.ai";

test("signed-in requests use the session bearer and explicit workspace", () => {
  const signal = new AbortController().signal;
  const init = batchRequestInit(base, "session-token", "acme", {
    method: "POST", headers: { Authorization: "Bearer stale", "Content-Type": "application/json" },
  }, signal);
  assert.equal(init.headers.get("Authorization"), "Bearer session-token");
  assert.equal(init.headers.get("X-InferencePort-Org"), "acme");
  assert.equal(init.headers.get("Content-Type"), "application/json");
  assert.equal(init.redirect, "error");
  assert.equal(init.signal, signal);
  const personal = batchRequestInit(base, "session-token", undefined, {}, signal);
  assert.equal(personal.headers.get("X-InferencePort-Org"), "");
  assert.equal(personal.headers.has("X-InferencePort-Org"), true);
});

test("block bearer forwarding to untrusted endpoints", () => {
  for (const host of ["http://api.inferenceport.ai", "https://api.inferenceport.ai.example.com", "https://attacker.test", "https://user@api.inferenceport.ai"]) {
    assert.throws(() => batchRequestInit(host, "token", undefined, {}, new AbortController().signal));
  }
});

test("workspace key changes on owner, user or endpoint change, not token refresh", () => {
  const key = batchWorkspaceKey(base, "user", "org");
  assert.equal(key, batchWorkspaceKey(base, "user", "org"));
  assert.notEqual(key, batchWorkspaceKey(base, "other", "org"));
  assert.notEqual(key, batchWorkspaceKey(base, "user"));
  assert.notEqual(key, batchWorkspaceKey("https://staging-api.inferenceport.ai", "user", "org"));
});

test("spending roles can manage jobs; read-only org roles cannot", () => {
  for (const role of [undefined, "owner", "admin", "member"]) assert.equal(canSpendBatchCredits(role), true);
  for (const role of ["auditor", "billing_manager", "unknown"]) assert.equal(canSpendBatchCredits(role), false);
});

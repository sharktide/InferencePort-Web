const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function loadTs(file) {
  const compiled = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const moduleScope = { exports: {} };
  vm.runInNewContext(compiled, { exports: moduleScope.exports, module: moduleScope });
  return moduleScope.exports;
}

const { accountFunctionUrl, deleteAccount } = loadTs(path.join(__dirname, "../src/lib/accountDeletion.ts"));
const base = "https://dpixehhdbtzsbckfektd.supabase.co/functions/v1/";
const request = {
  verifyEndpoint: base + "verify_password",
  deleteEndpoint: base + "delete_account",
  hostname: "inferenceport.ai",
  accessToken: "token",
};

function fakeFetch(...responses) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init });
    const { status = 200, body = {} } = responses[calls.length - 1] ?? {};
    return { ok: status < 300, status, json: async () => body };
  };
  return { calls, impl };
}

test("uses the same-origin proxy on the deployed hosts only", () => {
  for (const host of ["inferenceport.ai", "console.inferenceport.ai", "preview.vercel.app"]) {
    assert.equal(accountFunctionUrl(base + "delete_account", host), "/account-fn/delete_account");
  }
  assert.equal(accountFunctionUrl(base + "delete_account", "localhost"), base + "delete_account");
  assert.equal(accountFunctionUrl(base + "other", "inferenceport.ai"), base + "other");
  assert.equal(accountFunctionUrl("https://example.com/delete_account", "inferenceport.ai"), "https://example.com/delete_account");
});

test("vercel.json proxies both account functions, ahead of the console host route", () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(__dirname, "../../vercel.json"), "utf8"));
  assert.equal(vercel.rewrites[0].source, "/account-fn/:name(verify_password|delete_account)");
  assert.equal(vercel.routes[0].src, "^/account-fn/(verify_password|delete_account)$");
  assert.equal(vercel.routes[0].dest, base + "$1");
});

test("sends the sign-in token with the password check and the delete", async () => {
  const { calls, impl } = fakeFetch();
  await deleteAccount({ ...request, credentials: { email: "a@b.c", password: "pw" }, fetchImpl: impl });
  assert.deepEqual(calls.map((c) => c.url), ["/account-fn/verify_password", "/account-fn/delete_account"]);
  for (const { init } of calls) {
    assert.equal(init.headers.Authorization, "Bearer token");
    assert.equal(init.credentials, "include");
  }
});

test("accounts without a password go straight to delete", async () => {
  const { calls, impl } = fakeFetch();
  await deleteAccount({ ...request, fetchImpl: impl });
  assert.equal(calls.length, 1);
});

test("a wrong password stops before anything is deleted", async () => {
  const { calls, impl } = fakeFetch({ status: 401, body: { error: "Invalid credentials" } });
  await assert.rejects(
    deleteAccount({ ...request, credentials: { email: "a@b.c", password: "no" }, fetchImpl: impl }),
    { message: "Incorrect password." },
  );
  assert.equal(calls.length, 1);
});

test("shows the server's reason when the delete fails", async () => {
  const { impl } = fakeFetch({ status: 500, body: { error: "Nope" } });
  await assert.rejects(deleteAccount({ ...request, fetchImpl: impl }), { message: "Nope" });
});

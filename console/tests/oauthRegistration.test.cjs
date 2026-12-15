const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const src = fs.readFileSync(path.join(__dirname, "../src/lib/oauthRegistration.ts"), "utf8");
const code = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
const exportsObject = {};
vm.runInNewContext(code, { exports: exportsObject, URL });
const { registrationPayload, registerOAuthClient } = exportsObject;
test("public and confidential clients use the correct authentication method", () => {
  const pub = registrationPayload(" Demo ", "https://example.com/callback\nhttp://localhost:3000/callback\nhttps://example.com/callback", "public");
  assert.equal(pub.client_name, "Demo");
  assert.equal(pub.redirect_uris.length, 2);
  assert.equal(pub.token_endpoint_auth_method, "none");
  assert.equal(registrationPayload("Server", "https://example.com/callback", "confidential").token_endpoint_auth_method, "client_secret_basic");
});
test("unsafe and malformed redirects are rejected", () => {
  for (const uri of ["https://example.com/*", "https://example.com/#", "http://example.com/callback", "javascript:alert(1)", "/callback", "https://user:pass@example.com/callback"]) {
    assert.throws(() => registrationPayload("Demo", uri, "public"));
  }
  assert.throws(() => registrationPayload(" ", "https://example.com/callback", "public"));
});
test("registration uses only the configured publishable key and returns credentials", async () => {
  const payload = registrationPayload("Server", "https://example.com/callback", "confidential");
  const config = {url:"https://project.supabase.co/",publishableKey:"publishable"};
  const result = await registerOAuthClient(config,payload,async (url, options) => {
    assert.equal(url,"https://project.supabase.co/auth/v1/oauth/clients/register");
    assert.equal(options.headers.apikey,"publishable");
    assert.equal(options.headers.Authorization,undefined);
    assert.equal(options.credentials,"omit");
    assert.equal(options.redirect,"error");
    assert.equal(JSON.parse(options.body).client_type,"confidential");
    return {ok:true,json:async()=>({client_id:"id",client_secret:"secret"})};
  });
  assert.equal(result.client_secret,"secret");
  await assert.rejects(registerOAuthClient(config,payload,async()=>({ok:false,status:429})),/Too many/);
  await assert.rejects(registerOAuthClient(config,payload,async()=>({ok:true,json:async()=>({client_id:"id"})})),/incomplete/);
});

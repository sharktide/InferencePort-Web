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
	const init = batchRequestInit(
		base,
		"session-token",
		"acme",
		{
			method: "POST",
			headers: { Authorization: "Bearer stale", "Content-Type": "application/json" },
		},
		signal,
	);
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
	for (const host of [
		"http://api.inferenceport.ai",
		"https://api.inferenceport.ai.example.com",
		"https://attacker.test",
		"https://user@api.inferenceport.ai",
	]) {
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
	for (const role of [undefined, "owner", "admin", "member"])
		assert.equal(canSpendBatchCredits(role), true);
	for (const role of ["auditor", "billing_manager", "unknown"])
		assert.equal(canSpendBatchCredits(role), false);
});

test("playground prompts become independent non-streaming chat requests", () => {
	const messages = [{ role: "system", content: "Be concise." }];
	const rows = exportsObj
		.batchRows(["First", "Second"], "/v1/chat/completions", {
			model: "example",
			messages,
			temperature: 0.3,
			stream: true,
		})
		.map((line) => JSON.parse(line));
	assert.notEqual(rows[0].custom_id, rows[1].custom_id);
	assert.equal(rows[1].body.messages.length, 2);
	assert.equal(rows[1].body.messages[0].content, "Be concise.");
	assert.equal(rows[1].body.messages[1].content, "Second");
	assert.equal(rows[1].body.temperature, 0.3);
	assert.equal("stream" in rows[1].body, false);
	assert.equal(messages.length, 1);
});

test("embedding rows preserve settings and enforce request limits", () => {
	const settings = { model: "example", dimensions: 256, encoding_format: "float" };
	const endpoint = "/v1/embeddings";
	const row = JSON.parse(exportsObj.batchRows(["Text"], endpoint, settings)[0]);
	assert.deepEqual(row.body, { ...settings, input: "Text" });
	assert.equal(row.url, endpoint);
	assert.throws(() => exportsObj.batchRows([], endpoint, settings));
	assert.throws(() => exportsObj.batchRows(Array(50001), endpoint, settings));
});

test("only the selected native endpoint enables batch controls", () => {
  const endpoint = "/v1/chat/completions";
  const base = { id: "example", batch_endpoints: [endpoint] };
  const supports = exportsObj.supportsBatch;
  assert.equal(supports(base, endpoint), true);
  assert.equal(supports(base, "/v1/embeddings"), false);
  assert.equal(supports({ id: "embed", batch_endpoints: ["/v1/embeddings"] }, "/v1/embeddings"), true);
  for (const model of [undefined, {}, { id: "example" }, { ...base, is_ready: false },
    { ...base, service_tier: "flex" }, { ...base, resolved_model: "example" },
    { ...base, batch_endpoints: endpoint }]) assert.equal(supports(model, endpoint), false);
});

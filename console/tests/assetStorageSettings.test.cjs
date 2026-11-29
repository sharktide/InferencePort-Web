const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../src/lib/assetStorageSettings.ts"), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
const exportsObject = {};
vm.runInNewContext(compiled, { exports: exportsObject, URLSearchParams });
const { mergeAssetPolicy, normalizeAssetPolicy, loadAssetBuckets } = exportsObject;
const policy = { enabled: true, bucket_id: "bucket", modalities: ["image"], model_mode: "all", models: [], prefix: "generated/", organize: true, expires_in: 86400, allow_request_overrides: true };
const snap = (changes = {}, mode = "custom") => ({ mode, policy: { ...policy, ...changes } });
const privateBucket = [{ id: "bucket", name: "bucket", status: "active", visibility: "private" }];

test("preserve unrelated fields changed since editor load", () => {
  const merged = mergeAssetPolicy(snap(), snap({ prefix: "new/" }), snap({ expires_in: 900 }));
  assert.equal(merged.policy.prefix, "new/");
  assert.equal(merged.policy.expires_in, 900);
});
test("reject conflicting edits to same field or policy mode", () => {
  assert.throws(() => mergeAssetPolicy(snap(), snap({ prefix: "a/" }), snap({ prefix: "b/" })), /changed elsewhere/);
  assert.throws(() => mergeAssetPolicy(snap(), snap({}, "disabled"), snap({ prefix: "b/" })), /changed elsewhere/);
  assert.throws(() => mergeAssetPolicy(snap(), snap({ model_mode: "include", models: ["a"] }), snap({ model_mode: "exclude", models: ["b"] })), /changed elsewhere/);
});
test("disabled policy can be saved despite invalid hidden fields", () => {
  const value = normalizeAssetPolicy({ ...policy, enabled: false, model_mode: "include", expires_in: 0 }, []);
  assert.equal(value.enabled, false);
  assert.equal(value.model_mode, "all");
  assert.equal(value.expires_in, 86400);
});
test("validate visible expiration and filter before PUT", () => {
  for (const expires_in of [0, 59, 604801, 60.5, NaN]) {
    assert.throws(() => normalizeAssetPolicy({ ...policy, expires_in }, privateBucket), /URL lifetime/);
  }
  assert.throws(() => normalizeAssetPolicy({ ...policy, model_mode: "include" }, privateBucket), /Select at least one model/);
  assert.equal(normalizeAssetPolicy({ ...policy, expires_in: 60 }, privateBucket).expires_in, 60);
  assert.equal(normalizeAssetPolicy({ ...policy, expires_in: 0 }, [{ ...privateBucket[0], visibility: "public" }]).expires_in, 86400);
});
test("repeated continuation cursor fails without looping", async () => {
  let calls = 0;
  await assert.rejects(loadAssetBuckets(async () => { calls++; return { buckets: [], continuation_token: "same" }; }, () => true), /repeated a cursor/);
  assert.equal(calls, 2);
});
test("unique pagination is bounded, deduplicated and cancellable", async () => {
  let calls = 0;
  await assert.rejects(loadAssetBuckets(async () => ({ buckets: [], continuation_token: String(++calls) }), () => true), /Too many/);
  assert.equal(calls, 100);
  calls = 0;
  const rows = await loadAssetBuckets(async () => ({ buckets: [privateBucket[0]], continuation_token: ++calls === 1 ? "next" : null }), () => true);
  assert.equal(rows.length, 1);
  await assert.rejects(loadAssetBuckets(async () => { throw new Error("should not fetch"); }, () => false), /Workspace changed/);
});

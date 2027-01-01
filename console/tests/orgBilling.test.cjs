const test = require("node:test");
const assert = require("node:assert/strict");
const { isOrgBilled } = require("./load.cjs")("lib/orgBilling.ts");

test("everything the playground can run is billed to the organization", () => {
  for (const path of [
    "/v1/chat/completions", "/v1/images/generations", "/v1/videos", "/v1/audio/speech",
    "/v1/3d/generations", "/v1/embeddings", "/v1/systemone", "/v1/me", "/v1/credits/ledger?limit=5",
  ]) assert.equal(isOrgBilled(path), true, path);
});

test("lookups and personal routes stay header-free", () => {
  for (const path of ["/v1/models", "/v1/agents/registry", "/v1/lightning-api-keys", "/usage", "/v1/systemone-x", "/v1/media"])
    assert.equal(isOrgBilled(path), false, path);
});

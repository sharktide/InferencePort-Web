const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../src/lib/modelProviders.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const exportsObj = {};
vm.runInNewContext(compiled, { exports: exportsObj, module: { exports: exportsObj } });
const { modelProviders, providerLogoUrl } = exportsObj;
const plain = (value) => JSON.parse(JSON.stringify(value));

test("uses named catalog providers and preserves canonical logo domains", () => {
  assert.deepEqual(plain(modelProviders([
    { domain: "azure.com", name: "Microsoft Azure" },
    { domain: "aws.com", name: "Amazon Bedrock" },
    { domain: "google.com", name: "Google Vertex" },
    { domain: "inferenceport.ai", name: "InferencePort Cloud" },
  ])), [
    { domain: "azure.com", name: "Microsoft Azure", website: "https://azure.microsoft.com/" },
    { domain: "aws.com", name: "Amazon Bedrock", website: "https://aws.amazon.com/bedrock/" },
    { domain: "google.com", name: "Google Vertex", website: "https://cloud.google.com/vertex-ai" },
    { domain: "inferenceport.ai", name: "InferencePort Cloud", website: "https://inferenceport.ai" },
  ]);
});

test("deduplicates identities and rejects invalid or intermediary domains", () => {
  assert.deepEqual(plain(modelProviders([
    null, "azure.com", { domain: "javascript:alert(1)", name: "Bad" },
    { domain: "https://example.com", name: "Bad" },
    { domain: "example.com/path", name: "Bad" },
    { domain: "example.com@other.com", name: "Bad" },
    { domain: "openrouter.ai", name: "Router" },
    { domain: "vercel.com", name: "Router" },
    { domain: "gpu.ai", name: "Router" },
    { domain: "example.com", name: "" },
    { domain: " BAS ETEN.COM ", name: "Bad" },
    { domain: " BASETEN.COM ", name: " Baseten " },
    { domain: "baseten.com", name: "Duplicate" },
  ])), [{ domain: "baseten.com", name: "Baseten", website: "https://baseten.com" }]);
});

test("older catalogs and empty provider arrays do not infer verified identities", () => {
  for (const value of [undefined, null, [], ["aws.com"], { domain: "aws.com", name: "Amazon Bedrock" }]) {
    assert.deepEqual(plain(modelProviders(value)), []);
  }
});

test("Brandfetch uses the canonical domain and current theme", () => {
  assert.match(providerLogoUrl("azure.com", "light"), /^https:\/\/cdn\.brandfetch\.io\/azure\.com\?c=/);
  assert.equal(providerLogoUrl("google.com", "dark").endsWith("&theme=dark"), true);
  assert.equal(providerLogoUrl("google.com", "light").includes("theme=dark"), false);
});

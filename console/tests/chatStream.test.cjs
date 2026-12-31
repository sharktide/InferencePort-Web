const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../src/components/console/playground/chatStream.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;

/** Runs requestCompletion against a fake streamed response made of the given chunks. */
async function run(chunks, failure) {
  const pending = [...chunks];
  const body = new ReadableStream({
    pull(controller) {
      if (pending.length) return controller.enqueue(new TextEncoder().encode(pending.shift()));
      return failure ? controller.error(failure) : controller.close();
    },
  });
  const exportsObj = {};
  vm.runInNewContext(compiled, {
    exports: exportsObj,
    require: () => ({ assertOk: async (r) => r, jsonHeaders: () => ({}) }),
    fetch: async () => new Response(body, { headers: { "content-type": "text/event-stream" } }),
    TextDecoder,
  });
  let text = "";
  try {
    const usage = await exportsObj.requestCompletion("https://example.test", {}, {}, new AbortController().signal, (d) => {
      text += d.content ?? "";
    });
    return { text, usage, error: null };
  } catch (error) {
    return { text, usage: null, error };
  }
}

const delta = (content, finish = null) =>
  `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: finish }] })}\n\n`;

test("a reply ending in [DONE] is complete", async () => {
  const result = await run([delta("Hello"), "data: [DONE]\n\n"]);
  assert.equal(result.error, null);
  assert.equal(result.text, "Hello");
});

test("a finish_reason is enough when [DONE] is missing", async () => {
  const result = await run([delta("Hello"), delta("", "stop")]);
  assert.equal(result.error, null);
});

test("usage sent after the finish_reason is still read", async () => {
  const usage = `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 3, completion_tokens: 5 } })}\n\n`;
  const result = await run([delta("Hi", "stop"), usage, "data: [DONE]\n\n"]);
  assert.equal(result.usage.completionTokens, 5);
});

test("a stream that just stops is reported as cut off, keeping what arrived", async () => {
  const result = await run([delta("Hel")]);
  assert.equal(result.error?.name, "CutOffError");
  assert.equal(result.text, "Hel");
});

test("a dropped connection is reported as cut off", async () => {
  const result = await run([delta("Hel")], new TypeError("network error"));
  assert.equal(result.error?.name, "CutOffError");
});

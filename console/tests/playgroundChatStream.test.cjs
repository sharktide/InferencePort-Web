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
  Object,
  Array,
  Number,
  String,
  Math,
  Promise,
  setTimeout,
  clearTimeout,
  TextDecoder,
  TextEncoder,
});
const { requestChatCompletion, InterruptedStreamError, INTERRUPTED_STREAM_MESSAGE, STALLED_STREAM_MESSAGE } = moduleContext.exports;

const URL_BASE = "https://api.test/v1/chat/completions";
const encoder = new TextEncoder();
const idle = () => new Promise((resolve) => setTimeout(resolve, 20));

function streamResponse(chunks) {
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(typeof chunk === "string" ? encoder.encode(chunk) : chunk);
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

function liveStream() {
  let controller;
  const stream = new ReadableStream({ start: (c) => { controller = c; } });
  return {
    response: new Response(stream, { status: 200, headers: { "Content-Type": "text/event-stream" } }),
    push: (chunk) => controller.enqueue(typeof chunk === "string" ? encoder.encode(chunk) : chunk),
    close: () => controller.close(),
    fail: (error) => controller.error(error),
  };
}

async function run(chunks, options = {}) {
  fetchImpl = async () => streamResponse(chunks);
  const deltas = [];
  const usage = await requestChatCompletion(
    URL_BASE,
    { access_token: "token" },
    { stream: true },
    options.signal ?? new AbortController().signal,
    (delta) => deltas.push(delta),
  );
  return { usage, text: deltas.map((delta) => delta.content ?? "").join("") };
}

async function expectInterrupted(chunks) {
  fetchImpl = async () => streamResponse(chunks);
  const deltas = [];
  const promise = requestChatCompletion(URL_BASE, {}, {}, new AbortController().signal, (delta) => deltas.push(delta));
  let caught = null;
  await promise.catch((error) => { caught = error; });
  assert.ok(caught instanceof InterruptedStreamError, `expected InterruptedStreamError, got ${caught?.name}`);
  return { error: caught, text: deltas.map((delta) => delta.content ?? "").join("") };
}

test("a normal stream ends at [DONE] with content and usage", async () => {
  const { usage, text } = await run([
    'data: {"choices":[{"delta":{"content":"Hello "},"finish_reason":null}]}\n\n',
    'data: {"choices":[{"delta":{"content":"world"}}]}\n\n',
    'data: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":4,"completion_tokens":2}}\n\n',
    "data: [DONE]\r\n\r\n",
  ]);
  assert.equal(text, "Hello world");
  assert.equal(usage.promptTokens, 4);
  assert.equal(usage.completionTokens, 2);
});

test("the terminal marker split across chunks still completes", async () => {
  const { text } = await run([
    'data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n',
    "da",
    "ta: [DO",
    "NE]\n\n",
  ]);
  assert.equal(text, "Hi");
});

test("a multibyte character split across byte chunks is decoded intact", async () => {
  const payload = 'data: {"choices":[{"delta":{"content":"café ☕"}}]}\n\n';
  const bytes = encoder.encode(payload);
  const cut = payload.indexOf("é") + 1;
  const { text } = await run([bytes.slice(0, cut), bytes.slice(cut), "data: [DONE]\n\n"]);
  assert.equal(text, "café ☕");
});

test("a finish_reason without [DONE] is a complete response", async () => {
  const { usage, text } = await run([
    'data: {"choices":[{"delta":{"content":"done"}}]}\n\n',
    'data: {"choices":[{"delta":{},"finish_reason":"length"}],"usage":{"prompt_tokens":1,"completion_tokens":1}}\n\n',
  ]);
  assert.equal(text, "done");
  assert.equal(usage.completionTokens, 1);
});

test("EOF after partial content is interrupted and keeps the text", async () => {
  const { error, text } = await expectInterrupted([
    'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"lo"}}]}\n\n',
  ]);
  assert.equal(text, "Hello");
  assert.equal(error.message, INTERRUPTED_STREAM_MESSAGE);
});

test("EOF before any data is interrupted, not a success", async () => {
  const { text } = await expectInterrupted([]);
  assert.equal(text, "");
});

test("usage alone is not treated as completion", async () => {
  const { error } = await expectInterrupted([
    'data: {"choices":[{"delta":{},"finish_reason":null}],"usage":{"prompt_tokens":3,"completion_tokens":4}}\n\n',
  ]);
  assert.equal(error.usage.promptTokens, 3);
  assert.equal(error.usage.completionTokens, 4);
});

test("an explicit error event rejects with the provider message", async () => {
  fetchImpl = async () => streamResponse([
    'event: error\ndata: {"error":{"message":"upstream failed"}}\n\n',
  ]);
  await assert.rejects(
    requestChatCompletion(URL_BASE, {}, {}, new AbortController().signal, () => {}),
    (error) => error.message === "upstream failed" && !(error instanceof InterruptedStreamError),
  );
});

test("a reader failure is reported as an interruption", async () => {
  const live = liveStream();
  fetchImpl = async () => live.response;
  const promise = requestChatCompletion(URL_BASE, {}, {}, new AbortController().signal, () => {});
  live.push('data: {"choices":[{"delta":{"content":"x"}}]}\n\n');
  await idle();
  live.fail(new Error("socket hang up"));
  await assert.rejects(
    promise,
    (error) => error instanceof InterruptedStreamError && error.cause?.message === "socket hang up",
  );
});

test("a user abort stays an AbortError and keeps the partial text", async () => {
  const live = liveStream();
  const controller = new AbortController();
  fetchImpl = async () => {
    controller.signal.addEventListener("abort", () =>
      live.fail(Object.assign(new Error("aborted"), { name: "AbortError" })),
    );
    return live.response;
  };
  const deltas = [];
  const promise = requestChatCompletion(URL_BASE, {}, {}, controller.signal, (delta) => deltas.push(delta));
  live.push('data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n');
  await idle();
  controller.abort();
  await assert.rejects(
    promise,
    (error) => error.name === "AbortError" && !(error instanceof InterruptedStreamError),
  );
  assert.equal(deltas.map((delta) => delta.content).join(""), "Hel");
});

test("the reader lock is released after completion", async () => {
  const response = streamResponse(['data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n']);
  fetchImpl = async () => response;
  await requestChatCompletion(URL_BASE, {}, {}, new AbortController().signal, () => {});
  assert.equal(response.body.locked, false);
});

test("the payg-usage frame contributes confirmed token counts", async () => {
  const { usage } = await run([
    'data: {"choices":[{"delta":{"content":"hi"}}]}\n\n',
    'event: payg-usage\ndata: {"payg_input_tokens":9,"payg_output_tokens":5}\n\n',
    "data: [DONE]\n\n",
  ]);
  assert.equal(usage.promptTokens, 9);
  assert.equal(usage.completionTokens, 5);
});

test("ordinary JSON completions keep their behaviour", async () => {
  fetchImpl = async () => new Response(
    JSON.stringify({ choices: [{ message: { content: "plain" } }], usage: { prompt_tokens: 2, completion_tokens: 1 } }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
  const deltas = [];
  const usage = await requestChatCompletion(URL_BASE, {}, { stream: false }, new AbortController().signal, (delta) => deltas.push(delta));
  assert.equal(deltas.map((delta) => delta.content).join(""), "plain");
  assert.equal(usage.promptTokens, 2);
  assert.equal(usage.completionTokens, 1);
});

test("an HTTP error still surfaces the API message", async () => {
  fetchImpl = async () => new Response(JSON.stringify({ detail: "Insufficient credits" }), {
    status: 402,
    headers: { "Content-Type": "application/json" },
  });
  await assert.rejects(
    requestChatCompletion(URL_BASE, {}, {}, new AbortController().signal, () => {}),
    /Insufficient credits/,
  );
});

test("a finish_reason settles the call even when the provider keeps the stream open", async () => {
  const live = liveStream();
  fetchImpl = async () => live.response;
  const deltas = [];
  const promise = requestChatCompletion(
    URL_BASE, {}, {}, new AbortController().signal,
    (delta) => deltas.push(delta),
    { finishGraceMs: 20 },
  );
  live.push('data: {"choices":[{"delta":{"content":"done"}}]}\n\n');
  await idle();
  live.push('data: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":2,"completion_tokens":1}}\n\n');
  const usage = await promise;
  assert.equal(deltas.map((delta) => delta.content).join(""), "done");
  assert.equal(usage.promptTokens, 2);
  assert.equal(usage.completionTokens, 1);
});

test("a usage frame that trails the finish_reason is still captured", async () => {
  const live = liveStream();
  fetchImpl = async () => live.response;
  const promise = requestChatCompletion(
    URL_BASE, {}, {}, new AbortController().signal, () => {},
    { finishGraceMs: 120 },
  );
  live.push('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n');
  await idle();
  live.push('data: {"choices":[],"usage":{"prompt_tokens":3,"completion_tokens":7}}\n\n');
  const usage = await promise;
  assert.equal(usage.promptTokens, 3);
  assert.equal(usage.completionTokens, 7);
});

test("a transport failure after the finish_reason is not reported as an interruption", async () => {
  const live = liveStream();
  fetchImpl = async () => live.response;
  const promise = requestChatCompletion(URL_BASE, {}, {}, new AbortController().signal, () => {});
  live.push('data: {"choices":[{"delta":{"content":"done"},"finish_reason":"stop"}]}\n\n');
  await idle();
  live.fail(new Error("socket hang up"));
  const usage = await promise;
  assert.equal(usage.promptTokens, undefined);
  assert.equal(usage.completionTokens, undefined);
});

test("a stream that stops sending data is interrupted instead of hanging", async () => {
  const live = liveStream();
  fetchImpl = async () => live.response;
  const promise = requestChatCompletion(
    URL_BASE, {}, {}, new AbortController().signal, () => {},
    { idleTimeoutMs: 20 },
  );
  live.push('data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n');
  let caught = null;
  await promise.catch((error) => { caught = error; });
  assert.ok(caught instanceof InterruptedStreamError);
  assert.equal(caught.message, STALLED_STREAM_MESSAGE);
  assert.equal(live.response.body.locked, false);
});

test("an error frame with plain text keeps the provider's message", async () => {
  fetchImpl = async () => streamResponse(['event: error\ndata: upstream overloaded\n\n']);
  await assert.rejects(
    requestChatCompletion(URL_BASE, {}, {}, new AbortController().signal, () => {}),
    (error) => error.message === "upstream overloaded" && !(error instanceof InterruptedStreamError),
  );
});

test("an error frame with a top-level message keeps the provider's message", async () => {
  fetchImpl = async () => streamResponse(['event: error\ndata: {"message":"model not found"}\n\n']);
  await assert.rejects(
    requestChatCompletion(URL_BASE, {}, {}, new AbortController().signal, () => {}),
    /model not found/,
  );
});

test("a later usage chunk cannot overwrite payg-usage counts", async () => {
  const { usage } = await run([
    'data: {"choices":[{"delta":{"content":"hi"}}]}\n\n',
    'event: payg-usage\ndata: {"payg_input_tokens":9,"payg_output_tokens":5}\n\n',
    'data: {"choices":[],"usage":{"prompt_tokens":4,"completion_tokens":2}}\n\n',
    "data: [DONE]\n\n",
  ]);
  assert.equal(usage.promptTokens, 9);
  assert.equal(usage.completionTokens, 5);
});

test("a usage chunk with missing fields keeps the confirmed counts", async () => {
  const { usage } = await run([
    'event: payg-usage\ndata: {"payg_input_tokens":9,"payg_output_tokens":5}\n\n',
    'data: {"choices":[],"usage":{"prompt_tokens":4}}\n\n',
    "data: [DONE]\n\n",
  ]);
  assert.equal(usage.promptTokens, 9);
  assert.equal(usage.completionTokens, 5);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

/* The caller lifecycle is React-free so the retry/partial-retention decisions
   and busy-state ownership can be tested without a DOM. */
const source = fs.readFileSync(
  path.join(__dirname, "../src/components/console/playground/chatRunLifecycle.ts"),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;

const moduleContext = { exports: {} };
vm.runInNewContext(compiled, { exports: moduleContext.exports, module: moduleContext, Object, Boolean });
const {
  errorForThread,
  hasRetainableReply,
  interruptedStats,
  mapMsg,
  mapThread,
  retryTargetIndex,
  shouldClearBusy,
  streamEndDecision,
} = moduleContext.exports;

const assistant = (extra = {}) => ({ role: "assistant", content: "", ...extra });
const user = () => ({ role: "user", content: "hi" });
/* The module runs in its own VM realm, so compare the decision fields, not prototypes. */
const plain = (decision) => ({
  keepNew: decision.keepNew,
  keepSuperseded: decision.keepSuperseded,
  interrupted: decision.interrupted,
});
const decide = (end, input) => plain(streamEndDecision(end, input));

test("a completed reply replaces the one it regenerated", () => {
  assert.deepEqual(
    decide("completed", { hasContent: true, hasStats: true, supersedes: true }),
    { keepNew: true, keepSuperseded: false, interrupted: false },
  );
});

test("an interrupted reply with text is kept and offers a retry", () => {
  assert.deepEqual(
    decide("interrupted", { hasContent: true, hasStats: false, supersedes: true }),
    { keepNew: true, keepSuperseded: false, interrupted: true },
  );
});

test("an interrupted reply with only confirmed usage is kept", () => {
  assert.deepEqual(
    decide("interrupted", { hasContent: false, hasStats: true, supersedes: false }),
    { keepNew: true, keepSuperseded: false, interrupted: true },
  );
});

test("an interrupted retry with nothing new restores the earlier partial reply", () => {
  assert.deepEqual(
    decide("interrupted", { hasContent: false, hasStats: false, supersedes: true }),
    { keepNew: false, keepSuperseded: true, interrupted: false },
  );
});

test("a failed retry keeps the partial reply it was replacing", () => {
  assert.deepEqual(
    decide("failed", { hasContent: false, hasStats: false, supersedes: true }),
    { keepNew: false, keepSuperseded: true, interrupted: false },
  );
});

test("a failed first attempt leaves no empty message behind", () => {
  assert.deepEqual(
    decide("failed", { hasContent: false, hasStats: false, supersedes: false }),
    { keepNew: false, keepSuperseded: false, interrupted: false },
  );
});

test("a user stop keeps partial text but never offers a retry", () => {
  assert.deepEqual(
    decide("aborted", { hasContent: true, hasStats: false, supersedes: true }),
    { keepNew: true, keepSuperseded: false, interrupted: false },
  );
  assert.deepEqual(
    decide("aborted", { hasContent: false, hasStats: false, supersedes: true }),
    { keepNew: false, keepSuperseded: true, interrupted: false },
  );
});

test("interruption stats report only confirmed usage", () => {
  const stats = interruptedStats({ promptTokens: 4, completionTokens: 8 }, 2000);
  assert.equal(stats.estimated, false);
  assert.equal(stats.completionTokens, 8);
  assert.equal(stats.promptTokens, 4);
  assert.equal(stats.tps, 4);
  assert.equal(interruptedStats({ promptTokens: 4 }, 2000), undefined);
  assert.equal(interruptedStats({}, 0), undefined);
});

test("a reply is retained when it has text, reasoning or stats", () => {
  assert.equal(hasRetainableReply({ text: "", reasoning: "" }), false);
  assert.equal(hasRetainableReply({ text: "a", reasoning: "" }), true);
  assert.equal(hasRetainableReply({ text: "", reasoning: "why" }), true);
  assert.equal(hasRetainableReply({ text: "", reasoning: "", stats: interruptedStats({ completionTokens: 2 }, 10) }), true);
});

test("only a trailing interrupted reply offers a retry", () => {
  assert.equal(retryTargetIndex([]), -1);
  assert.equal(retryTargetIndex([user(), assistant({ interrupted: true })]), 1);
  /* Continuing the conversation supersedes the interrupted turn. */
  assert.equal(retryTargetIndex([user(), assistant({ interrupted: true }), user()]), -1);
  assert.equal(retryTargetIndex([user(), assistant({ interrupted: true }), user(), assistant()]), -1);
  assert.equal(retryTargetIndex([user(), assistant()]), -1);
});

test("a retry marker in another thread does not leak across a thread switch", () => {
  const first = [user(), assistant({ interrupted: true })];
  const second = [user(), assistant()];
  assert.equal(retryTargetIndex(first), 1);
  assert.equal(retryTargetIndex(second), -1);
});

test("only the run that owns the abort controller clears busy", () => {
  const controller = {};
  assert.equal(shouldClearBusy(controller, controller), true);
  assert.equal(shouldClearBusy(controller, {}), false);
  assert.equal(shouldClearBusy(controller, null), false);
});

/* ---------- Caller behaviour: a run in one thread while the user reads another ---------- */

const threadA = () => ({
  id: "a",
  title: "First chat",
  updatedAt: 1,
  messages: [
    { id: "u-a", role: "user", content: "first" },
    { id: "r-a", role: "assistant", content: "", status: "streaming" },
  ],
});

const threadB = () => ({
  id: "b",
  title: "Second chat",
  updatedAt: 2,
  messages: [
    { id: "u-b", role: "user", content: "second" },
    { id: "r-b", role: "assistant", content: "finished", status: "done" },
  ],
});

test("an in-flight run keeps updating its own thread after the user switches away", () => {
  const start = [threadA(), threadB()];
  /* Tokens keep arriving for thread A while the user is looking at thread B. */
  const streamed = mapMsg(start, "a", "r-a", (m) => ({ ...m, content: "partial reply" }));
  assert.equal(streamed[0].messages[1].content, "partial reply");
  /* The thread on screen and its finished reply are not touched at all. */
  assert.equal(streamed[1], start[1]);
  assert.equal(streamed[0].messages[0], start[0].messages[0]);
});

test("an interrupted run settles in its own thread when the user switched away", () => {
  const start = [threadA(), threadB()];
  const decision = plain(streamEndDecision("interrupted", { hasContent: true, hasStats: false, supersedes: false }));
  assert.deepEqual(decision, { keepNew: true, keepSuperseded: false, interrupted: true });

  const settled = mapMsg(start, "a", "r-a", (m) => ({
    ...m,
    content: "partial reply",
    status: "stopped",
    interrupted: decision.interrupted || undefined,
  }));

  /* The interrupted reply keeps its retry action in its own thread... */
  assert.equal(settled[0].messages[1].interrupted, true);
  assert.equal(retryTargetIndex(settled[0].messages), 1);
  /* ...while the thread the user switched to is unchanged and offers no retry. */
  assert.equal(settled[1], start[1]);
  assert.equal(retryTargetIndex(settled[1].messages), -1);
});

test("a second run in another thread keeps the busy flag after the first one ends", () => {
  const firstRun = {};
  const secondRun = {};
  /* The user started a run in thread B, so thread A finishing late must not clear busy. */
  assert.equal(shouldClearBusy(firstRun, secondRun), false);
  assert.equal(shouldClearBusy(secondRun, secondRun), true);
});

test("a run's error stays in its own thread", () => {
  assert.equal(errorForThread({ message: "stream interrupted", threadId: "a" }, "a"), "stream interrupted");
  /* The user switched to thread B before the failure arrived: nothing is shown there. */
  assert.equal(errorForThread({ message: "stream interrupted", threadId: "a" }, "b"), null);
  assert.equal(errorForThread({ message: "stream interrupted", threadId: "a" }, null), null);
});

test("form errors without a thread are always shown", () => {
  assert.equal(errorForThread({ message: "Pick a vision model" }, "a"), "Pick a vision model");
  assert.equal(errorForThread(null, "a"), null);
});

test("mapThread rewrites only the named thread", () => {
  const start = [threadA(), threadB()];
  const next = mapThread(start, "b", (t) => ({ ...t, title: "Renamed", updatedAt: 3 }));
  assert.equal(next[0], start[0]);
  assert.equal(next[1].title, "Renamed");
  assert.equal(next[1].messages, start[1].messages);
});

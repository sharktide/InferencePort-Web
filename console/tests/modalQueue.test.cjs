const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../src/components/modalQueue.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const exportsObject = {};
vm.runInNewContext(compiled, { exports: exportsObject });
const { createModalQueue, cancelValue, REPLACEMENT_ACTIVATION_GUARD_MS } = exportsObject;

const request = (id, type = "confirm") => ({ id, type });

function harness(guardMs) {
  const rendered = [];
  const settled = [];
  const queue = createModalQueue({
    onChange: (active) => rendered.push(active ? active.id : null),
    onSettle: (entry, value) => settled.push([entry.id, value]),
    guardMs,
  });
  return { queue, rendered, settled };
}

test("requests render one at a time in arrival order", () => {
  const { queue, rendered } = harness(500);
  queue.enqueue(request("a"));
  queue.enqueue(request("b"));
  queue.enqueue(request("c"));
  assert.equal(queue.active.id, "a");
  /* Spread into a host-realm array: values created inside the vm realm fail deepStrictEqual. */
  assert.deepEqual([...queue.pending].map((entry) => entry.id), ["b", "c"]);
  assert.deepEqual(rendered, ["a"]);
  queue.settle("a", true, 1000);
  assert.equal(queue.active.id, "b");
  assert.deepEqual(rendered, ["a", "b"]);
});

test("the tail of the dismissing gesture cannot answer the replacement dialog", () => {
  const { queue, settled } = harness(500);
  queue.enqueue(request("first"));
  queue.enqueue(request("second"));
  assert.equal(queue.settle("first", true, 1000), true);
  assert.equal(queue.active.id, "second");
  /* Second click of the same double-click: inside the guard window, so it is dropped. */
  assert.equal(queue.settle("second", true, 1200), false);
  assert.equal(queue.active.id, "second");
  assert.equal(settled.length, 1);
  /* A deliberate activation after the window is accepted. */
  assert.equal(queue.settle("second", true, 1500), true);
  assert.equal(queue.active, null);
  assert.deepEqual(settled, [["first", true], ["second", true]]);
});

test("guard window starts at the dismissing activation and expires", () => {
  const { queue } = harness(REPLACEMENT_ACTIVATION_GUARD_MS);
  queue.enqueue(request("a"));
  queue.enqueue(request("b"));
  assert.equal(queue.guardUntil, null);
  queue.settle("a", true, 400);
  assert.equal(queue.guardUntil, 400 + REPLACEMENT_ACTIVATION_GUARD_MS);
  assert.equal(queue.settle("b", true, 899), false);
  assert.equal(queue.settle("b", true, 900), true);
});

test("a freshly opened dialog accepts its first activation", () => {
  const { queue } = harness(500);
  queue.enqueue(request("only"));
  assert.equal(queue.guardUntil, null);
  assert.equal(queue.settle("only", true, 1), true);
});

test("a dismissal without a user activation does not arm the guard", () => {
  const { queue } = harness(500);
  queue.enqueue(request("a"));
  queue.enqueue(request("b"));
  queue.settle("a", false);
  assert.equal(queue.guardUntil, null);
  assert.equal(queue.settle("b", true, 1), true);
});

test("closing settles every pending caller once with its cancel value", () => {
  const { queue, settled, rendered } = harness(500);
  queue.enqueue(request("alert", "alert"));
  queue.enqueue(request("confirm", "confirm"));
  queue.enqueue(request("prompt", "prompt"));
  queue.close();
  assert.equal(queue.active, null);
  assert.deepEqual([...queue.pending], []);
  assert.deepEqual(settled, [["alert", undefined], ["confirm", false], ["prompt", null]]);
  assert.deepEqual(rendered, ["alert", null]);
  assert.equal(queue.closed, true);
});

test("requests arriving after close settle immediately instead of hanging", () => {
  const { queue, settled, rendered } = harness(500);
  queue.close();
  const before = rendered.length;
  queue.enqueue(request("late-confirm", "confirm"));
  queue.enqueue(request("late-prompt", "prompt"));
  queue.enqueue(request("late-alert", "alert"));
  assert.deepEqual(settled, [["late-confirm", false], ["late-prompt", null], ["late-alert", undefined]]);
  assert.equal(queue.active, null);
  assert.equal(rendered.length, before);
  /* Nothing was pushed onto the queue, so a long-lived caller leaves no residue. */
  assert.deepEqual([...queue.pending], []);
});

test("a repeated settle for the same request resolves the caller once", () => {
  const { queue, settled } = harness(500);
  queue.enqueue(request("a"));
  assert.equal(queue.settle("a", true, 10), true);
  assert.equal(queue.settle("a", true, 900), false);
  assert.equal(queue.settle("missing", true, 900), false);
  assert.deepEqual(settled, [["a", true]]);
});

test("reopening restores service after a development remount", () => {
  const { queue } = harness(500);
  queue.close(false);
  assert.equal(queue.closed, true);
  queue.reopen();
  assert.equal(queue.closed, false);
  queue.enqueue(request("fresh"));
  assert.equal(queue.active.id, "fresh");
});

test("cancel values match each request kind", () => {
  assert.equal(cancelValue("alert"), undefined);
  assert.equal(cancelValue("confirm"), false);
  assert.equal(cancelValue("prompt"), null);
});

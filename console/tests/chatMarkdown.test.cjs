const test = require("node:test");
const assert = require("node:assert/strict");
const { parseBlocks } = require("./load.cjs")("lib/chatMarkdown.ts");

const p = (text) => ({ t: "p", text });
const list = (ordered, items, start = 1) => ({ t: "list", ordered, start, items });

test("numbered steps with code between them stay one list", () => {
  const src = "1. Install\n\n   ```sh\n   npm i\n     x\n   ```\n\n2. Run\n\n3. Done\n\nBye";
  assert.deepEqual(parseBlocks(src), [
    list(true, [[p("Install"), { t: "code", lang: "sh", code: "npm i\n  x" }], [p("Run")], [p("Done")]]), p("Bye")]);
});

test("a list interrupted by unindented content keeps its number", () => {
  const blocks = parseBlocks("1. One\n\n```\ncode\n```\n\n2. Two");
  assert.deepEqual(blocks.map((b) => b.t), ["list", "code", "list"]);
  assert.equal(blocks[2].start, 2);
});

test("nested lists", () => {
  for (const pad of ["  ", "   ", "    "]) {
    assert.deepEqual(parseBlocks(`- a\n${pad}- b\n${pad}- c\n- d`), [list(false, [[p("a"), list(false, [[p("b")], [p("c")]])], [p("d")]])], JSON.stringify(pad));
    assert.deepEqual(parseBlocks(`1. a\n${pad}- b\n2. c`), [list(true, [[p("a"), list(false, [[p("b")]])], [p("c")]])], JSON.stringify(pad));
  }
});

test("tabs indent lists and survive inside code", () => {
  assert.deepEqual(parseBlocks("- a\n\t- b"), [list(false, [[p("a"), list(false, [[p("b")]])]])]);
  assert.deepEqual(parseBlocks("```make\nall:\n\tcc x.c\n```"), [{ t: "code", lang: "make", code: "all:\n\tcc x.c" }]);
  assert.deepEqual(parseBlocks("- a\n  ```\n  all:\n  \tcc\n  ```"), [list(false, [[p("a"), { t: "code", lang: "", code: "all:\n\tcc" }]])]);
});

test("plain lists, wrapped lines and mixed markers", () => {
  assert.deepEqual(parseBlocks("- a\nwrapped\n- b"), [list(false, [[p("a\nwrapped")], [p("b")]])]);
  assert.deepEqual(parseBlocks("- a\n1. b"), [list(false, [[p("a")]]), list(true, [[p("b")]])]);
  assert.deepEqual(parseBlocks("- a\n\nText"), [list(false, [[p("a")]]), p("Text")]);
  assert.deepEqual(parseBlocks("- a\n---\n- b").map((b) => b.t), ["list", "hr", "list"]);
});

test("a longer fence can contain a shorter one", () => {
  assert.deepEqual(parseBlocks("````md\n```js\nx\n```\n````\nafter"), [{ t: "code", lang: "md", code: "```js\nx\n```" }, p("after")]);
  assert.deepEqual(parseBlocks("~~~\na\n```\n~~~"), [{ t: "code", lang: "", code: "a\n```" }]);
});

test("streaming prefixes never fail, and hostile nesting is bounded", () => {
  const src = "# T\n\n1. a\n   - b\n\n     ```py\n     x\n     ```\n2. c\n> q\n\n***\n";
  for (let i = 0; i <= src.length; i++) assert.ok(Array.isArray(parseBlocks(src.slice(0, i))));
  assert.ok(parseBlocks("> ".repeat(5000) + "x"));
  assert.ok(parseBlocks("- ".repeat(5000) + "x"));
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { videoPercent, videoPhase } = require("./load.cjs")("lib/videoJob.ts");

test("API and OpenAI status names", () => {
  assert.deepEqual(["pending", "processing", "completed", "failed"].map(videoPhase), ["queued", "in_progress", "completed", "failed"]);
  assert.deepEqual(["queued", "in_progress", "cancelled", "expired", undefined].map(videoPhase),
    ["queued", "in_progress", "failed", "failed", "queued"]);
});

test("progress is a percentage, and unknown until something is reported", () => {
  assert.deepEqual([0, 0.5, 1, 42, 250].map(videoPercent), [undefined, 50, 100, 42, 100]);
  assert.deepEqual([null, "0.5", NaN, -1].map(videoPercent), [undefined, undefined, undefined, undefined]);
});

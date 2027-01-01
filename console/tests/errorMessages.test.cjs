const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const panels = path.join(__dirname, "../src/components/console/panels");
const files = ["AgentsPanel", "ApiKeyPanel", "AssetStorageSettings", "BillingPanel",
  "BucketsPanel", "DeployPanel", "ModelsPanel", "UsageGraph"];

/* `new Error(body.detail)` prints "[object Object]" for validation errors, whose detail is a list. */
test("panels read API errors through errorMessage", () => {
  for (const file of files) {
    const source = fs.readFileSync(path.join(panels, `${file}.tsx`), "utf8");
    assert.match(source, /errorMessage\(/, file);
    assert.doesNotMatch(source, /\.detail \|\|/, file);
  }
});

/* Compile one TypeScript module without imports and return its exports. */
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

module.exports = (file) => {
  const source = fs.readFileSync(path.join(__dirname, "../src", file), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = { exports: {} };
  new Function("exports", "module", code)(mod.exports, mod);
  return mod.exports;
};

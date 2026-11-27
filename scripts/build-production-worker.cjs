const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const target = path.join(__dirname, "../.production-worker");
fs.mkdirSync(target, { recursive: true });
for (const name of ["types", "db", "extract", "net", "analyze", "worker"]) {
  const source = fs.readFileSync(path.join(__dirname, "../lib/production", name + ".ts"), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }
  }).outputText;
  fs.writeFileSync(path.join(target, name + ".js"), output);
}
fs.writeFileSync(path.join(target, "package.json"), JSON.stringify({ type: "commonjs" }));
console.log("Production worker built in .production-worker/");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(file, mocks) {
  const module = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }
  }).outputText;
  new Function("require", "module", "exports", source)((id) => mocks[id] || require(id), module, module.exports);
  return module.exports;
}

async function main() {
  let session = null;
  let entitlement = { memberActive: false, canDownload: false, planCode: null };
  let conversions = 0;
  const route = load("app/api/content-units/[id]/document-pages/route.ts", {
    "@/lib/server-auth": {
      getServerSession: async () => session,
      applyAuthCookies: (response) => response.headers.set("X-Test-Refreshed", "true")
    },
    "@/lib/material-access": { getMaterialEntitlement: async () => entitlement },
    "@/lib/content-units": {
      getContentUnitDownloadFilePath: async (slug) => slug === "missing" ? null : { path: "test.docx", title: "测试资料" }
    },
    "@/lib/material-preview": { supportsMaterialPreview: () => true },
    "@/lib/material-document-preview": {
      materialDocumentPageCount: async () => { conversions++; return 6; },
      materialDocumentPage: async (_file, page) => { conversions++; return Buffer.from("PNG page " + page); }
    }
  });
  const open = (query = "", id = "annual-material") => route.GET(new Request("http://localhost/api/content-units/" + id + "/document-pages" + query), { params: { id } });

  assert.equal((await open()).status, 401);
  session = { user: { id: "verified-user" }, refreshedTokens: {} };
  assert.equal((await open()).status, 403);
  entitlement = { memberActive: true, canDownload: true, planCode: "monthly" };
  assert.equal((await open()).status, 403);
  assert.equal(conversions, 0);

  entitlement = { memberActive: true, canDownload: true, planCode: "annual" };
  const manifest = await open();
  assert.equal(manifest.status, 200);
  assert.deepEqual(await manifest.json(), { pages: 6 });
  assert.equal(manifest.headers.get("cache-control"), "private, no-store");
  assert.equal(manifest.headers.get("x-test-refreshed"), "true");
  const page = await open("?page=2");
  assert.equal(page.status, 200);
  assert.equal(page.headers.get("content-type"), "image/png");
  assert.equal(await page.text(), "PNG page 2");
  assert.equal((await open("?page=2", "missing")).status, 404);
  for (const invalid of ["0", "abc", "1001", "1.5", "-1"]) {
    assert.equal((await open("?page=" + invalid)).status, 400, "Invalid page " + invalid);
  }
  assert.equal(conversions, 2, "Invalid and denied requests never render document pages");

  const reader = fs.readFileSync(path.join(__dirname, "..", "components/AnnualMaterialReader.tsx"), "utf8");
  assert.match(reader, /matchMedia\("\(max-width: 1023px\)"\)/);
  assert.match(reader, /Array\.from\(\{ length: pageCount \}/, "Every real PDF page is rendered");
  assert.match(reader, /上下滑动查看全部/);
  assert.match(reader, /document-preview/, "Desktop keeps the native PDF reader");
  assert.match(reader, /document-pages/, "Mobile uses page images instead of the PDF plugin");
  assert.match(reader, /重试本页/);
  const renderer = fs.readFileSync(path.join(__dirname, "..", "lib/material-document-preview.ts"), "utf8");
  assert.match(renderer, /pdfinfo/);
  assert.match(renderer, /pdftoppm/);
  assert.match(renderer, /String\(page\)/);

  console.log("PASS: mobile full-page scrolling, real page count, annual authorization, page retries, desktop fallback");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });

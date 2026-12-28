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
  let entitlementError = false;
  let previewError = false;
  let conversions = 0;
  const entitlementCalls = [];
  const route = load("app/api/content-units/[id]/document-preview/route.ts", {
    "@/lib/server-auth": {
      getServerSession: async () => session,
      applyAuthCookies: (response) => response.headers.set("X-Test-Refreshed", "true")
    },
    "@/lib/material-access": {
      getMaterialEntitlement: async (id) => {
        entitlementCalls.push(id);
        if (entitlementError) throw Error("database unavailable");
        return entitlement;
      }
    },
    "@/lib/content-units": {
      getContentUnitDownloadFilePath: async (slug) => slug === "missing" ? null : {
        path: "test.docx",
        title: "测试资料",
        file: { originalName: "测试资料.docx" }
      }
    },
    "@/lib/material-preview": { supportsMaterialPreview: (file) => /\.(docx|pdf)$/.test(file) },
    "@/lib/material-document-preview": {
      materialDocumentPreview: async () => {
        conversions++;
        if (previewError) throw Error("converter unavailable");
        return Buffer.from("%PDF-1.7\nfull document");
      }
    }
  });
  const open = (id = "annual-material") => route.GET(new Request("http://localhost/api/content-units/" + id + "/document-preview"), { params: { id } });

  assert.equal((await open()).status, 401);
  assert.equal(conversions, 0, "Guests cannot convert or read full documents");

  session = { user: { id: "verified-user" }, refreshedTokens: {} };
  assert.equal((await open()).status, 403);
  entitlement = { memberActive: true, canDownload: true, planCode: "monthly" };
  assert.equal((await open()).status, 403, "Monthly members do not receive annual-only preview");
  entitlement = { memberActive: true, canDownload: true, planCode: "quarterly" };
  assert.equal((await open()).status, 403, "Quarterly members do not receive annual-only preview");
  entitlement = { memberActive: true, canDownload: true, planCode: null };
  assert.equal((await open()).status, 403, "Legacy download access alone does not grant annual preview");
  entitlement = { memberActive: false, canDownload: false, planCode: "annual" };
  assert.equal((await open()).status, 403, "Expired annual members cannot preview");
  assert.equal(conversions, 0, "Every rejected request is stopped before document conversion");

  entitlement = { memberActive: true, canDownload: true, planCode: "annual" };
  const preview = await open();
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get("content-type"), "application/pdf");
  assert.equal(preview.headers.get("cache-control"), "private, no-store");
  assert.equal(preview.headers.get("x-test-refreshed"), "true");
  assert.match(preview.headers.get("content-disposition"), /^inline;/);
  assert.match(preview.headers.get("content-disposition"), /filename\*=UTF-8''/);
  assert.match(await preview.text(), /^%PDF-/);
  assert.equal(conversions, 1);
  assert.equal((await open("missing")).status, 404);

  entitlementError = true;
  const originalError = console.error;
  console.error = () => {};
  try {
    assert.equal((await open()).status, 503);
    entitlementError = false;
    previewError = true;
    assert.equal((await open()).status, 503);
  } finally {
    console.error = originalError;
  }
  assert.deepEqual(entitlementCalls.every((id) => id === "verified-user"), true, "Only the server session user is authorized");

  const page = fs.readFileSync(path.join(__dirname, "..", "app/materials/[id]/page.tsx"), "utf8");
  assert.match(page, /entitlement\.planCode === "annual"/);
  assert.match(page, /<AnnualMaterialReader/);
  assert.match(page, /<MaterialDetailClient/, "Non-members retain the original detail page");
  assert.match(page, /catch \(error\)/, "Entitlement failures fall back instead of blocking the detail page");
  const reader = fs.readFileSync(path.join(__dirname, "..", "components/AnnualMaterialReader.tsx"), "utf8");
  assert.match(reader, /document-preview/);
  assert.match(reader, /download\?attachment=1/);
  assert.match(reader, /年度会员专属 · 全文预览/);

  console.log("PASS: annual-only full preview, original download, denied access isolation, safe fallback");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });

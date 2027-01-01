const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function loadDownloadFile() {
  const module = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, "..", "lib/download-file.ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }
  }).outputText;
  new Function("require", "module", "exports", source)(require, module, module.exports);
  return module.exports;
}

const material = {
  id: "content-two",
  slug: "two",
  title: "双份任选资料",
  file_type: "DOCX",
  file_url: "/api/content-units/two/download"
};

async function main() {
  const { downloadMaterialFile } = loadDownloadFile();
  const original = {
    navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator"),
    window: globalThis.window,
    fetch: globalThis.fetch
  };

  try {
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { userAgent: "Mozilla/5.0 MicroMessenger/8.0.50" }
    });

    const requests = [];
    const navigations = [];
    globalThis.window = {
      location: {
        origin: "https://xiaoxuanvip.com",
        assign: (url) => navigations.push(url)
      }
    };
    globalThis.fetch = async (url, options = {}) => {
      requests.push({ url, options, body: JSON.parse(options.body || "{}") });
      return Response.json({ ticket: "single-ticket" });
    };

    const single = await downloadMaterialFile(material);
    assert.equal(single.ok, true);
    assert.equal(requests.length, 1, "单份购买直接生成专用下载链接");
    assert.deepEqual(requests[0].body, { browserLink: true });
    assert.equal(requests[0].options.credentials, "same-origin");
    assert.equal(navigations.length, 1);
    const singleTarget = new URL(navigations[0]);
    assert.equal(singleTarget.origin, "https://xiaoxuanvip.com");
    assert.equal(singleTarget.pathname, "/api/content-units/two/download");
    assert.equal(singleTarget.searchParams.get("ticket"), "single-ticket");
    assert.equal(singleTarget.searchParams.get("handoff"), "1");

    requests.length = 0;
    navigations.length = 0;
    globalThis.fetch = async (url, options = {}) => {
      const body = JSON.parse(options.body || "{}");
      requests.push({ url, options, body });
      if (body.redeem) return Response.json({ unlocked: true });
      return Response.json({ ticket: "second-ticket" });
    };

    const second = await downloadMaterialFile(material, true);
    assert.equal(second.ok, true);
    assert.equal(requests.length, 2, "双份第二份先解锁再生成专用下载链接");
    assert.deepEqual(requests[0].body, { redeem: true, unlockOnly: true });
    assert.deepEqual(requests[1].body, { browserLink: true });
    assert.equal(requests[1].options.credentials, "same-origin");
    assert.equal(new URL(navigations[0]).searchParams.get("ticket"), "second-ticket");

    requests.length = 0;
    navigations.length = 0;
    globalThis.fetch = async (url, options = {}) => {
      requests.push({ url, options });
      return Response.json({ error: "需要年卡", code: "ANNUAL_MEMBERSHIP_REQUIRED" }, { status: 403 });
    };
    const denied = await downloadMaterialFile(material);
    assert.equal(denied.ok, false);
    assert.equal(denied.membershipRequired, true);
    assert.equal(navigations.length, 0, "权限失败不能跳转或显示下载成功");

    globalThis.fetch = async () => { throw new Error("offline"); };
    const offline = await downloadMaterialFile(material);
    assert.equal(offline.ok, false);
    assert.equal(offline.error, "网络异常，请稍后重试。");

    console.log("PASS: WeChat single purchase, second selection, scoped handoff, permission errors, and network failure");
  } finally {
    if (original.navigator) Object.defineProperty(globalThis, "navigator", original.navigator);
    else delete globalThis.navigator;
    if (original.window === undefined) delete globalThis.window;
    else globalThis.window = original.window;
    globalThis.fetch = original.fetch;
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });

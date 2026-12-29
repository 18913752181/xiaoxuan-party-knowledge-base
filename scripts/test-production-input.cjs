const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const ts = require("typescript");
const JSZip = require("jszip");

const ROOT = path.resolve(__dirname, "..");
const TEST_PARENT = path.join(ROOT, "tmp");
const BROWSER = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PORT = 7110;
const DEBUG_PORT = 9333;
const URL = `http://127.0.0.1:${PORT}/admin/production`;

function load(file, mocks = {}) {
  const module = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(path.join(ROOT, file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }
  }).outputText;
  new Function("require", "module", "exports", source)((id) => mocks[id] || require(id), module, module.exports);
  return module.exports;
}

async function testDocumentAndService() {
  const types = load("lib/production/types.ts");
  const extract = load("lib/production/extract.ts", { "./types": types });
  const document = load("lib/production/document.ts");
  const publicDetail = load("lib/public-detail.ts");
  const deepseek = load("lib/production/deepseek.ts", { "../public-detail": publicDetail });
  const calls = [];
  let item;
  const db = {
    insert: async (table, body, ignore) => {
      calls.push({ table, body, ignore });
      if (table === "production_sources") return [];
      if (table === "production_events") return [body];
      return [{ ...body, id: "12345678-1234-1234-1234-123456789012", status: "pending", revision: 1 }];
    },
    rows: async (table) => {
      if (table === "production_settings") return [{ weights: { authority: 30, practicality: 35, recency: 20, completeness: 15 } }];
      assert.equal(table, "production_candidates");
      return [item];
    },
    rpc: async (name, body) => {
      calls.push({ table: name, body });
      assert.equal(name, "production_reserve");
      return true;
    },
    rpcOne: async (name, body) => {
      calls.push({ table: name, body });
      assert.equal(name, "production_review");
      return { ...item, status: "rejected" };
    }
  };
  const temporary = fs.mkdtempSync(path.join(TEST_PARENT, "production-service-test-"));
  const previous = process.cwd();
  try {
    process.chdir(temporary);
    const service = load("lib/production/service.ts", {
      "../material-title": load("lib/material-title.ts"), "../content-units": {}, "../topics": { listTopics: async () => ["支部建设", "换届选举"] },
      "./db": {}, "./types": types, "./extract": extract, "./document": document, "./deepseek": deepseek
    });
    const previousAiKey = process.env.DEEPSEEK_API_KEY;
    const previousAiBase = process.env.DEEPSEEK_BASE_URL;
    const previousAiModel = process.env.DEEPSEEK_MODEL;
    const previousFetch = global.fetch;
    let aiRequest;
    process.env.DEEPSEEK_API_KEY = "test-deepseek-key";
    process.env.DEEPSEEK_BASE_URL = "https://deepseek.test/v1";
    process.env.DEEPSEEK_MODEL = "deepseek-chat";
    global.fetch = async (url, init) => {
      assert.equal(url, "https://deepseek.test/v1/chat/completions");
      aiRequest = JSON.parse(init.body);
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({
        review: "正文格式已检查，占位符需替换。", topic: "换届选举", summary: "党支部换届选举工作流程简介",
        tags: ["换届", "选举", "DeepSeek 检查"], stage: "会前准备", scenarios: "适用于党支部换届资料核对。",
        policyBasis: "《不得虚构的制度》", notices: "替换占位符后使用。", faq: "", note: "人工核对后再上传。",
        previous: "", next: "", organizationLevels: "党支部", workSections: "组织工作", workItems: "换届选举"
      }) } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    try {
      item = await service.prepareMaterial(db, {
        content: "换届选举<测试>&流程\n\n一、会前准备\n\n第一段：会前准备。\n\n（一）收入情况。  全年收入合计 XX 元，公示 7 个工作日。\n\n　　第二段：核对 <人选> & 选票。  下一句前不留空格。"
      }, "12345678-0000-0000-0000-000000000001");
    } finally {
      global.fetch = previousFetch;
      if (previousAiKey === undefined) delete process.env.DEEPSEEK_API_KEY; else process.env.DEEPSEEK_API_KEY = previousAiKey;
      if (previousAiBase === undefined) delete process.env.DEEPSEEK_BASE_URL; else process.env.DEEPSEEK_BASE_URL = previousAiBase;
      if (previousAiModel === undefined) delete process.env.DEEPSEEK_MODEL; else process.env.DEEPSEEK_MODEL = previousAiModel;
    }
    assert.equal(item.status, "pending");
    assert.equal(item.line, "material");
    assert.equal(item.rights, "original");
    assert.equal(item.topic, "换届选举");
    assert.equal(item.summary, "党支部换届选举工作流程简介");
    assert.equal(item.analysis_method, "deepseek");
    assert(item.analysis.includes("占位符需替换"));
    assert.deepEqual(item.tags, ["换届", "选举"]);
    assert.equal(item.staged_file.form.scenarios, "适用于党支部换届资料核对。");
    assert.equal(item.staged_file.form.notices, "", "内部处理提示不得进入用户详情");
    assert.equal(item.staged_file.form.note, "", "人工核对提示不得进入用户详情");
    assert(!/占位符|人工核对|DeepSeek|\bAI\b/i.test(Object.values(item.staged_file.form).join("\n")), "用户详情不得包含内部处理措辞");
    assert.equal(item.staged_file.form.workItems, "换届选举");
    assert.equal(item.staged_file.form.policyBasis, "", "不得写入原文没有的制度依据");
    assert.equal(aiRequest.model, "deepseek-chat");
    const aiInput = JSON.parse(aiRequest.messages[1].content);
    assert(aiInput.content.includes("全年收入合计XX元，公示7个工作日。"));
    assert(!/[\t \u3000]/.test(aiInput.content), "DeepSeek 必须收到清理空格后的正文");
    assert.equal(item.staged_file.name.endsWith(".docx"), true);
    assert.equal(item.staged_file.name.startsWith("【小宣资料库】"), true);
    const source = calls.find((call) => call.table === "production_sources");
    assert.equal(source.body.id, "xiaoxuan-manual-files");
    assert.equal(source.ignore, true);
    assert(calls.some((call) => call.table === "production_events" && call.body.action === "manual_material_prepared"));
    const file = path.join(temporary, "data", "production-staging", item.staged_file.path);
    const zip = await JSZip.loadAsync(fs.readFileSync(file));
    const xml = await zip.file("word/document.xml").async("string");
    assert(xml.includes("换届选举&lt;测试&gt;&amp;流程"));
    assert(xml.includes("（一）收入情况。全年收入合计XX元，公示7个工作日。"));
    assert(xml.includes("第二段：核对&lt;人选&gt;&amp;选票。下一句前不留空格。"));
    const visibleText = Array.from(xml.matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>/g), (match) => match[1]).join("\n");
    assert(!/[\t \u3000]/.test(visibleText), "Word 正文不得保留水平空格");
    assert(!xml.includes("换届选举<测试>"));
    assert(xml.includes('w:eastAsia="方正小标宋"'));
    assert(xml.includes('w:eastAsia="仿宋_GB2312"'));
    assert(xml.includes('w:eastAsia="黑体"'));
    assert(!xml.includes("楷体"), "正文不得误用楷体");
    assert(xml.includes('<w:sz w:val="30"/>'));
    assert.equal((xml.match(/<w:ind w:firstLineChars="200" w:firstLine="600"\/>/g) || []).length, 3, "所有正文含（一）段落均首行缩进2字符");
    assert(xml.includes('<w:spacing w:lineRule="exact" w:line="560" w:before="0" w:after="0"/>'));
    assert(xml.includes('<w:pgMar w:top="1440" w:right="1797" w:bottom="1440" w:left="1797" w:header="720" w:footer="720" w:gutter="0"/>'));
    assert.equal((xml.match(/<w:p>/g) || []).length, 5, "空行不应生成多余空白段落");
    const header = await zip.file("word/header1.xml").async("string");
    const footer = await zip.file("word/footer1.xml").async("string");
    assert(header.includes("小宣资料库"));
    assert(footer.includes("https://xiaoxuanvip.com/"));
    const styles = await zip.file("word/styles.xml").async("string");
    assert(!styles.includes('<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:basedOn'));
    console.log("通过：原始要求中的仿宋小三、2字符缩进、28磅行距及页眉页脚已恢复，正文不误用楷体且句间无多余空格。");
    const deletion = await service.deletePreparedMaterial(db, item.id, item.revision, "actor");
    assert.equal(deletion.fileRemoved, true);
    assert.equal(fs.existsSync(file), false);
    assert(calls.some((call) => call.table === "production_review" && call.body.p_action === "reject" && call.body.p_id === item.id));
    console.log("通过：删除待审资料会核对版本、移出待上传队列并清理私有附件。");
    await assert.rejects(service.prepareMaterial(db, { content: "" }, "actor"), /第一行/);
    await assert.rejects(service.prepareMaterial(db, { content: "有效标题" }, "actor"), /下一行/);
    console.log("通过：单框首行生成标题、其余生成正文，自动匹配专题并保存为原创私有 DOCX 待审件。");
  } finally {
    process.chdir(previous);
    fs.rmSync(temporary, { recursive: true, force: true });
  }
}

function write(root, relative, content) {
  const target = path.join(root, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, "utf8");
}

function prepareBrowserApp(root) {
  write(root, "package.json", JSON.stringify({ private: true }, null, 2));
  write(root, "next.config.mjs", "export default {};\n");
  write(root, "postcss.config.mjs", fs.readFileSync(path.join(ROOT, "postcss.config.mjs"), "utf8"));
  write(root, "tailwind.config.ts", `import type { Config } from "tailwindcss";\nexport default { content: ["./app/**/*.{js,ts,jsx,tsx}"], theme: { extend: {} }, plugins: [] } satisfies Config;\n`);
  write(root, "tsconfig.json", JSON.stringify({ compilerOptions: { baseUrl: ".", paths: { "@/*": ["./*"] }, jsx: "preserve" }, include: ["**/*.ts", "**/*.tsx"] }, null, 2));
  write(root, "app/layout.tsx", `import "./globals.css";\nexport default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="zh-CN"><body>{children}</body></html>; }\n`);
  write(root, "app/page.tsx", "export default function Home() { return null; }\n");
  write(root, "app/globals.css", fs.readFileSync(path.join(ROOT, "app", "globals.css"), "utf8"));
  write(root, "app/admin/production/page.tsx", fs.readFileSync(path.join(ROOT, "app", "admin", "production", "page.tsx"), "utf8"));
  write(root, "app/admin/new/page.tsx", fs.readFileSync(path.join(ROOT, "app", "admin", "new", "page.tsx"), "utf8"));
  write(root, "components/admin/ConfirmDialog.tsx", fs.readFileSync(path.join(ROOT, "components", "admin", "ConfirmDialog.tsx"), "utf8"));
  write(root, "components/admin/MaterialEditSection.tsx", fs.readFileSync(path.join(ROOT, "components", "admin", "MaterialEditSection.tsx"), "utf8"));
  write(root, "components/WorkClassificationFields.tsx", fs.readFileSync(path.join(ROOT, "components", "WorkClassificationFields.tsx"), "utf8"));
  write(root, "lib/work-panorama.ts", fs.readFileSync(path.join(ROOT, "lib", "work-panorama.ts"), "utf8"));
  write(root, "lib/public-detail.ts", fs.readFileSync(path.join(ROOT, "lib", "public-detail.ts"), "utf8"));
  write(root, "app/api/admin/topics/route.ts", `import { NextResponse } from "next/server";
export async function GET() { return NextResponse.json({ topics: ["支部建设", "换届选举"] }); }
`);
  write(root, "app/api/admin/materials/route.ts", `import { NextResponse } from "next/server";
export async function GET() { return NextResponse.json({ materials: [] }); }
`);
  write(root, "app/api/admin/production/route.ts", `import { NextResponse } from "next/server";
import { writeFile } from "node:fs/promises";
import path from "node:path";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "模拟列表数据库故障" }, { status: 503 });
  return NextResponse.json({ item: {
    id, source_id: "xiaoxuan-manual-files", title: "党支部换届选举工作流程", topic: "换届选举",
    summary: "党支部换届选举工作流程简介", tags: ["换届", "选举"], status: "pending", revision: 1,
    analysis_method: "deepseek", analysis: "DeepSeek 已完成辅助检查并生成待审详情。正文格式已检查，占位符需替换。", policy_basis: "",
    staged_file: { name: "【小宣资料库】党支部换届选举工作流程.docx", path: id + ".docx", sha256: "test", form: {
      topic: "换届选举", summary: "党支部换届选举工作流程简介", tags: "换届、选举", stage: "会前准备",
      scenarios: "适用于党支部换届资料核对。", policyBasis: "", notices: "替换占位符后使用。", faq: "", note: "人工核对后再上传。",
      previous: "", next: "", organizationLevels: "党支部工作", workSections: "支部建设", workItems: "支部换届"
    } }
  } });
}
export async function POST(request: Request) {
  const body = await request.json();
  await writeFile(path.join(process.cwd(), "last-request.json"), JSON.stringify(body, null, 2));
  if (body.action === "delete_prepared") return NextResponse.json({ item: { id: body.id, fileRemoved: true } });
  const title = String(body.content || "").split("\\n").find((line) => line.trim()) || "";
  if (title.includes("失败")) return NextResponse.json({ error: "模拟生成失败，正文应保留" }, { status: 500 });
  return NextResponse.json({ item: { id: "12345678-1234-1234-1234-123456789012", title, topic: "自动匹配专题", status: "pending", revision: 1, fileName: title + ".docx" } });
}
`);
}

function stop(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
  else child.kill("SIGTERM");
}

async function waitForServer(child, logs) {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw Error(`测试服务器提前退出：${logs.join("")}`);
    try { await fetch(URL); return; } catch {}
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw Error(`测试服务器等待超时：${logs.join("")}`);
}

async function waitForDebug(child) {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw Error("Chrome 提前退出");
    try {
      const pages = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
      const page = pages.find((item) => item.type === "page" && item.url.includes("/admin/production"));
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw Error("Chrome 调试连接超时");
}

async function connectCdp(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let sequence = 0;
  const pending = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data));
    if (!message.id || !pending.has(message.id)) return;
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(Error(message.error.message)); else resolve(message.result);
  };
  return {
    send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = ++sequence;
        pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
    close() { socket.close(); }
  };
}

async function evaluate(cdp, expression) {
  const result = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}

async function waitFor(cdp, expression, description) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (await evaluate(cdp, expression)) return;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw Error(`浏览器验证超时：${description}`);
}

async function fill(cdp, id, value, textarea = false) {
  await evaluate(cdp, `(() => {
    const element = document.getElementById(${JSON.stringify(id)});
    const setter = Object.getOwnPropertyDescriptor(${textarea ? "HTMLTextAreaElement" : "HTMLInputElement"}.prototype, "value").set;
    setter.call(element, ${JSON.stringify(value)});
    element.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  })()`);
}

async function testBrowser() {
  const root = fs.mkdtempSync(path.join(TEST_PARENT, "production-browser-test-"));
  prepareBrowserApp(root);
  const logs = [];
  const nextBin = path.resolve(ROOT, "..", "..", "node_modules", "next", "dist", "bin", "next");
  const server = spawn(process.execPath, [nextBin, "dev", "--hostname", "127.0.0.1", "--port", String(PORT)], {
    cwd: root, env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" }, stdio: ["ignore", "pipe", "pipe"], windowsHide: true
  });
  server.stdout.on("data", (chunk) => logs.push(chunk.toString()));
  server.stderr.on("data", (chunk) => logs.push(chunk.toString()));
  let chrome, cdp;
  try {
    await waitForServer(server, logs);
    const initial = await (await fetch(URL)).text();
    assert(!initial.includes("录入资料，生成待审件"));
    assert(!initial.includes("全部内容在这一个框里完成"));
    assert(initial.includes("生成待审资料"));
    chrome = spawn(BROWSER, [
      "--headless=new", "--disable-gpu", "--no-first-run", `--remote-debugging-port=${DEBUG_PORT}`,
      "--remote-allow-origins=*", `--user-data-dir=${path.join(root, "chrome-profile")}`,
      "--window-size=1280,1100", URL
    ], { stdio: "ignore", windowsHide: true });
    cdp = await connectCdp(await waitForDebug(chrome));
    await cdp.send("Runtime.enable");
    await cdp.send("Page.enable");
    await waitFor(cdp, `document.readyState === "complete" && !!document.getElementById("production-content")`, "录入框显示");
    await waitFor(cdp, `document.body.innerText.includes("模拟列表数据库故障")`, "列表故障反馈");
    assert.equal(await evaluate(cdp, `document.getElementById("production-content").getBoundingClientRect().height > 200`), true);
    assert.equal(await evaluate(cdp, `document.querySelectorAll("textarea").length === 1 && document.querySelectorAll("input").length === 0`), true);
    console.log("通过：页面只有一个内容框，没有独立标题或专题输入框；列表 503 时仍完整可用。");

    const title = "党支部换届选举工作流程（浏览器回归）";
    const body = "一、会前准备\n核对委员职数和候选人名单。\n\n二、会议流程\n严格按照现行制度执行。";
    const content = title + "\n\n" + body;
    await fill(cdp, "production-content", content, true);
    await waitFor(cdp, `!document.querySelector('button[type="submit"]').disabled`, "提交按钮启用");
    await evaluate(cdp, `document.querySelector('button[type="submit"]').click()`);
    await waitFor(cdp, `document.body.innerText.includes("已生成 Word 待审件")`, "生成成功反馈");
    const payload = JSON.parse(fs.readFileSync(path.join(root, "last-request.json"), "utf8"));
    assert.deepEqual(payload, { action: "prepare", content });
    assert.equal(await evaluate(cdp, `document.getElementById("production-content").value`), "");
    assert.equal(await evaluate(cdp, `document.body.innerText.includes(${JSON.stringify(title)})`), true);
    const screenshot = await cdp.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    const shot = path.join(ROOT, "preview-checks", "production-entry-restored.png");
    fs.mkdirSync(path.dirname(shot), { recursive: true });
    fs.writeFileSync(shot, Buffer.from(screenshot.data, "base64"));
    console.log("通过：真实 Chrome 在单个内容框完成填写并提交，payload 正确，已保存截图。");

    const deleteSelector = `button[aria-label=${JSON.stringify("删除" + title)}]`;
    assert.equal(await evaluate(cdp, `!!document.querySelector(${JSON.stringify(deleteSelector)})`), true);
    await evaluate(cdp, `document.querySelector(${JSON.stringify(deleteSelector)}).click()`);
    await waitFor(cdp, `document.body.innerText.includes("确定删除")`, "删除确认对话框");
    await evaluate(cdp, `Array.from(document.querySelectorAll('[role="dialog"] button')).find((button) => button.textContent.includes("确认删除")).click()`);
    await waitFor(cdp, `document.body.innerText.includes("已删除待审资料")`, "删除成功反馈");
    const deletePayload = JSON.parse(fs.readFileSync(path.join(root, "last-request.json"), "utf8"));
    assert.deepEqual(deletePayload, { action: "delete_prepared", id: "12345678-1234-1234-1234-123456789012", revision: 1 });
    assert.equal(await evaluate(cdp, `document.body.innerText.includes(${JSON.stringify(title)})`), false);
    console.log("通过：垃圾桶位于核对资料右侧，确认后发送正确删除参数并移除资料。");

    const failureContent = "生成失败回归测试\n\n这段正文在接口失败后必须保留。";
    await fill(cdp, "production-content", failureContent, true);
    await evaluate(cdp, `document.querySelector('button[type="submit"]').click()`);
    await waitFor(cdp, `document.body.innerText.includes("模拟生成失败，正文应保留")`, "生成失败反馈");
    assert.equal(await evaluate(cdp, `document.getElementById("production-content").value`), failureContent);
    await cdp.send("Page.reload", { ignoreCache: true });
    await waitFor(cdp, `document.readyState === "complete" && document.getElementById("production-content").value === ${JSON.stringify(failureContent)}`, "刷新后恢复浏览器草稿");
    console.log("通过：生成失败保留正文，刷新页面后录入草稿恢复，列表故障不隐藏录入区。");

    const detailUrl = `http://127.0.0.1:${PORT}/admin/new?draft=12345678-1234-1234-1234-123456789012`;
    await cdp.send("Page.navigate", { url: detailUrl });
    await waitFor(cdp, `document.readyState === "complete" && Array.from(document.querySelectorAll("label")).some((label) => label.textContent.includes("一句话简介") && label.querySelector("input").value === "党支部换届选举工作流程简介")`, "用户详情载入");
    assert.equal(await evaluate(cdp, `document.querySelector("h1").textContent`), "待审资料详情");
    assert.equal(await evaluate(cdp, `Array.from(document.querySelectorAll("label")).find((label) => label.textContent.includes("适用场景")).querySelector("textarea").value`), "适用于党支部换届资料核对。");
    assert.equal(await evaluate(cdp, `Array.from(document.querySelectorAll("label")).find((label) => label.textContent.includes("填写说明与注意事项")).querySelector("textarea").value`), "");
    assert.equal(await evaluate(cdp, `Array.from(document.querySelectorAll("label")).find((label) => label.textContent.includes("小宣提醒")).querySelector("textarea").value`), "");
    assert.equal(await evaluate(cdp, `/占位符|人工核对|DeepSeek|\\bAI\\b/i.test(document.body.innerText)`), false, "详情页不得展示内部处理措辞");
    const detailScreenshot = await cdp.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    fs.writeFileSync(path.join(ROOT, "preview-checks", "public-detail-clean.png"), Buffer.from(detailScreenshot.data, "base64"));
    console.log("通过：详情页只显示用户可读内容，旧数据中的占位符、人工核对和模型检查措辞也会被过滤。");
  } finally {
    if (cdp) cdp.close();
    stop(chrome);
    stop(server);
    fs.rmSync(root, { recursive: true, force: true });
  }
}

async function main() {
  fs.mkdirSync(TEST_PARENT, { recursive: true });
  await testDocumentAndService();
  await testBrowser();
  console.log("全部资料生产录入回归检查通过，测试服务与 Chrome 已停止。");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });

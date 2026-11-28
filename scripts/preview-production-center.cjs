// Local, in-memory interface preview. It serves the actual admin React page.
// It never loads server credentials, connects to Supabase or starts the worker.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const ts = require("typescript");
const root = path.join(__dirname, "..");
const port = Number(process.env.PRODUCTION_PREVIEW_PORT || 3038);
const compile = (file) => ts.transpileModule(fs.readFileSync(path.join(root, file), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React, esModuleInterop: true }
}).outputText;
const types = { exports: {} };
new Function("exports", compile("lib/production/types.ts"))(types.exports);
const { categories, canonicalUrl, resourceLine } = types.exports;
const sourceRows = [
  ["12371", "共产党员网", ["www.12371.cn", "news.12371.cn", "fuwu.12371.cn"], "https://www.12371.cn/special/dnfg/", "public_metadata"],
  ["people", "中国共产党新闻网", ["cpc.people.com.cn"], "https://cpc.people.com.cn/", "manual"],
  ["tjnu","天津师范大学党委组织部",["zzb.tjnu.edu.cn"],"https://zzb.tjnu.edu.cn/cybg.htm","public_metadata"],
  ["gduf","广东金融学院党委组织部",["zzb.gduf.edu.cn"],"https://zzb.gduf.edu.cn/xgxz/3.htm","public_metadata"],
  ["bjszjggw","北京市直机关党建",["www.bjszjggw.gov.cn"],"https://www.bjszjggw.gov.cn/res/bulletin/1017_13115/1734773512079.html","manual"],
  ["gwsoso", "公文搜", ["www.gwsoso.com", "gwsoso.com"], "https://www.gwsoso.com/", "manual"]
];
const sources = sourceRows.map(([id, name, hosts, seed, mode]) => ({
  id, name, hosts, seeds: [seed], mode, enabled: false,
  access_evidence: id === "12371" ? "公开栏目元数据；运行时仍检查 robots。" : "人工导入链接和合法元数据；自动访问条件待核验。",
  access_checked_at: null, interval_seconds: 5, max_pages: 10
}));
const samples = [
  ["推进领导干部能上能下规定", "https://www.12371.cn/2022/09/19/ARTI1663585073541774.shtml", 79, "党内法规制度与实务指导"],
  ["中国共产党政治协商工作条例", "https://www.12371.cn/2022/06/20/ARTI1655723954199302.shtml", 72, "党内法规制度与实务指导"],
  ["信访工作条例", "https://www.12371.cn/2022/04/08/ARTI1649381721454871.shtml", 68, "党风廉政建设与巡察整改"]
];
const items = samples.map(([title, url, score, category]) => ({
  id: crypto.randomUUID(), source_id: "12371", url, title, publisher: "", published_date: "",
  summary: "共产党员网公开资源的原文入口，可作为制度核验时的线索。请核对现行版本、适用范围及原始发布机构后决定是否采用。",
  file_type: "", category, topic: "支部建设", tags: ["制度索引"], line: "knowledge", rights: "unknown",
  rights_evidence: "", policy_status: "unverified", policy_basis: "", policy_checked_at: null,
  scores: { authority: 85, practicality: 70, recency: 30, completeness: 60 }, score,
  analysis: "演示评分用于展示审核优先级。该资源的制度有效性与发布权限仍待人工核验。",
  analysis_method: "rules", content_hash: "", duplicate_of: "", status: "pending", revision: 1,
  reviewed_revision: null, staged_file: null, material_slug: null, publish_token: null,
  discovered_at: new Date().toISOString(), updated_at: new Date().toISOString()
}));
items.push({ ...items[0], id: crypto.randomUUID(), title: "党支部换届选举会务清单（演示）", category: "党支部换届与委员补选", topic: "换届选举", line: "material", summary: "核对会前准备、会议材料与会后归档的实务清单示例。" });
let settings = { enabled: false, daily_requests: 60, daily_ai_calls: 10, weights: { authority: 30, practicality: 35, recency: 20, completeness: 15 } };
const tasks = [], events = [], attachments = new Map();
let eventId = 0;
function record(action, detail, id = null) {
  events.unshift({ id: ++eventId, action, detail, candidate_id: id, created_at: new Date().toISOString() });
}
record("preview_started", { mode: "本地内存演示", resource_links: 3 });
function json(response, data, status = 200) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(data));
}
async function readBody(request) {
  const parts = []; let size = 0;
  for await (const part of request) {
    size += part.length;
    if (size > 31 * 1024 * 1024) throw Error("文件过大");
    parts.push(part);
  }
  return Buffer.concat(parts);
}
function change(body) {
  if (body.action === "settings") {
    settings = { ...settings, ...body }; record("settings_changed", settings); return { ok: true };
  }
  if (body.action === "source") {
    const source = sources.find((row) => row.id === body.source_id);
    if (!source) throw Error("来源不存在");
    Object.assign(source, body, { access_checked_at: body.accessConfirmed ? new Date().toISOString() : null });
    record("source_changed", { source_id: source.id }); return { ok: true };
  }
  if (body.action === "enqueue" || body.action === "retry_task") {
    tasks.unshift({ id: crypto.randomUUID(), kind: "discover", status: "pending", attempts: 0, last_error: "本地预览中只展示排队状态" });
    record("task_queued", { source_id: body.source_id }); return { ok: true };
  }
  if (body.action === "import") {
    const source = sources.find((row) => row.id === body.source_id);
    if (!source || !body.title?.trim()) throw Error("请填写来源和标题");
    const url = canonicalUrl(body.url, source.hosts);
    if (items.some((item) => item.url === url)) throw Error("此链接已在候选区");
    const item = { ...items[0], id: crypto.randomUUID(), ...body, url, line: resourceLine(body.title), revision: 1, status: "pending", rights: "unknown", staged_file: null, discovered_at: new Date().toISOString() };
    items.unshift(item); record("manual_import", { url, title: item.title }, item.id); return { item };
  }
  const results = [];
  for (const selected of body.items || []) {
    const item = items.find((row) => row.id === selected.id);
    try {
      if (!item || item.revision !== selected.revision) throw Error("资料已变化，请刷新");
      if (body.action === "edit") {
        if (["published", "publishing"].includes(item.status)) throw Error("请先撤回");
        Object.assign(item, body.changes, { revision: item.revision + 1, status: "pending", reviewed_revision: null });
      } else if (body.action === "approve") {
        if (!body.confirm?.content || !body.confirm?.rights) throw Error("请确认内容和使用权限");
        if (item.rights === "unknown") throw Error("请先编辑使用权限并保存");
        if (item.line === "material" && (!item.staged_file || !["original", "commercial_licensed"].includes(item.rights) || !item.rights_evidence || item.policy_status !== "verified" || !body.confirm.policy)) throw Error("付费资料须逐项核验附件、授权证据和制度依据");
        if (item.policy_status === "outdated") throw Error("请核实制度状态");
        item.status = "approved"; item.reviewed_revision = item.revision;
      } else if (body.action === "publish") {
        if (item.line === "knowledge") throw Error("制度原文仅可引用");
        if (item.status !== "approved" || item.reviewed_revision !== item.revision) throw Error("当前版本尚未审核通过");
        item.status = "published"; item.material_slug = "production-" + item.id;
      } else if (body.action === "withdraw") {
        if (item.status !== "published") throw Error("仅可撤回已发布资料");
        item.status = "deferred"; item.revision++; item.reviewed_revision = null;
      } else if (body.action === "reanalyze") {
        item.analysis = "本地预览已展示重新初筛状态。"; item.analysis_method = "rules"; item.revision++;
      } else {
        item.status = ({ return: "returned", defer: "deferred", reject: "rejected" })[body.action] || item.status;
        item.reviewed_revision = null;
      }
      record(body.action, { revision: item.revision, preview: true }, item.id);
      results.push({ id: item.id, ok: true, slug: item.material_slug });
    } catch (error) { results.push({ id: selected.id, ok: false, error: error.message }); }
  }
  return { results };
}
const pageCode = compile("app/admin/production/page.tsx");
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>资料生产中心 · 本地预览</title><link rel="stylesheet" href="/styles.css"><body><div style="padding:12px 20px;background:#fff4d5;color:#735526;font:14px/1.6 system-ui">本地交互预览 · 演示数据 · 操作保存在当前预览进程</div><div id="root"></div><script src="/react.js"></script><script src="/react-dom.js"></script><script>const page={exports:{}}; const require=(name)=>name==="react"?window.React:{__esModule:true,default:(props)=>React.createElement("a",props,props.children)};new Function("require","module","exports","React",${JSON.stringify(pageCode).replace(/</g, "\\u003c")})(require,page,page.exports,React);ReactDOM.createRoot(document.getElementById("root")).render(React.createElement(page.exports.default));</script></body></html>`;
const assets = {
  "/react.js": path.join(root, "node_modules/react/umd/react.development.js"),
  "/react-dom.js": path.join(root, "node_modules/react-dom/umd/react-dom.development.js")
};
const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://127.0.0.1:" + port);
    if (assets[url.pathname]) {
      response.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" }); return response.end(fs.readFileSync(assets[url.pathname]));
    }
    if (url.pathname === "/styles.css") {
      const css = fs.readdirSync(path.join(root, ".next/static/css")).filter((name) => name.endsWith(".css"));
      response.writeHead(200, { "Content-Type": "text/css" }); return response.end(css.map((name) => fs.readFileSync(path.join(root, ".next/static/css", name), "utf8")).join("\n"));
    }
    const attachment = url.pathname.match(/^\/api\/admin\/production\/([a-f0-9-]+)\/file$/);
    if (attachment) {
      const item = items.find((row) => row.id === attachment[1]);
      if (!item) return json(response, { error: "资料不存在" }, 404);
      if (request.method === "POST") {
        const body = await readBody(request);
        const form = await new Request("http://localhost/file", { method: "POST", headers: { "Content-Type": request.headers["content-type"] }, body }).formData();
        const file = form.get("file");
        if (!file || item.revision !== Number(form.get("revision"))) throw Error("请选择文件并核对版本");
        attachments.set(item.id, Buffer.from(await file.arrayBuffer()));
        item.staged_file = { name: file.name, path: "preview-only", sha256: "" };
        item.revision++; item.status = "pending"; item.reviewed_revision = null;
        return json(response, { item });
      }
      if (!attachments.has(item.id)) return json(response, { error: "没有暂存文件" }, 404);
      response.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(item.staged_file.name) });
      return response.end(attachments.get(item.id));
    }
    if (url.pathname === "/api/admin/production") {
      if (request.method === "POST") return json(response, change(JSON.parse((await readBody(request)).toString("utf8"))));
      const p = url.searchParams;
      const filtered = items.filter((item) =>
        item.line === (p.get("line") === "knowledge" ? "knowledge" : "material") &&
        (!p.get("status") || item.status === p.get("status")) &&
        (!p.get("source") || item.source_id === p.get("source")) &&
        (!p.get("category") || item.category === p.get("category")) &&
        (!p.get("q") || item.title.includes(p.get("q"))) &&
        (!p.get("score") || item.score >= Number(p.get("score"))));
      const start = (Number(p.get("page")) || 0) * 50;
      const references = items.filter((item) => item.line === "knowledge" && item.policy_status !== "outdated").map(({ id, title, url }) => ({ id, title, url }));
      return json(response, { items: filtered.slice(start, start + 50), sources, settings, tasks, events: events.slice(0, 30), categories, references, topics: ["发展党员", "换届选举", "三会一课", "组织生活会", "主题党日", "支部建设"], aiConfigured: false });
    }
    if (url.pathname.startsWith("/materials/")) {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return response.end('<!doctype html><meta charset="utf-8"><p>演示发布记录已生成，真实发布页需在生产接入后验收。</p><a href="/">返回预览</a>');
    }
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    response.end(html);
  } catch (error) { json(response, { error: error.message }, 400); }
});
server.listen(port, "127.0.0.1", () => console.log("Local production-center preview: http://127.0.0.1:" + port));

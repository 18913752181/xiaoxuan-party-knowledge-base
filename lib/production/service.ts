import { cleanMaterialTitle } from "../material-title";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { createContentUnit, getContentUnitBySlug, updateContentUnitMeta, fileTypeFromName } from "../content-units";
import { listTopics } from "../topics";
import { ProductionDb } from "./db";
import { canonicalUrl, categories, resourceLine, type Candidate, type Settings, type Source } from "./types";
import { ruleAnalysis } from "./extract";
import { cleanMaterialText, createProductionDocument } from "./document";
import { reviewPreparedMaterialWithDeepSeek } from "./deepseek";

const privateRoot = path.join(process.cwd(), "data", "production-staging");
export function productionError(error: unknown) {
  const message = error instanceof Error ? error.message : "操作失败";
  const messages: Record<string, string> = {
    revision_conflict: "资料已变化，请刷新后重新审核",
    confirmation_required: "请确认内容与使用权限",
    duplicate_confirmation_required: "请核对疑似重复资料或不同版本",
    material_review_required: "付费资料须具备合法文件、授权证据、现行制度依据及逐项确认",
    index_rights_required: "请先确认索引的使用范围",
    outdated_policy: "制度状态存在疑问，请核实后再审核",
    reviewed_summary_required: "请填写完整标题和至少20字的独立资源简介",
    review_required: "当前版本尚未审核通过",
    publish_busy_or_unapproved: "发布尚在处理中，或资料未经批准；中断任务五分钟后可重试",
    withdraw_before_edit: "请先撤回已发布资料，再修改和重新审核"
  };
  return messages[message] || message;
}
export const productionDb = () => new ProductionDb();
export async function candidate(db: ProductionDb, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("候选编号无效");
  const value = (await db.rows<Candidate>("production_candidates", { id: "eq." + id }))[0];
  if (!value) throw new Error("候选不存在");
  return value;
}
export async function importResource(db: ProductionDb, body: Record<string, unknown>, actor: string) {
  const source = (await db.rows<Source>("production_sources", { id: "eq." + String(body.source_id) }))[0];
  if (!source) throw new Error("来源不存在");
  const url = canonicalUrl(String(body.url || ""), source.hosts);
  const title = cleanMaterialTitle(String(body.title || "")).slice(0, 180);
  const summary = String(body.summary || "").trim().slice(0, 500);
  if (!title) throw new Error("请填写资源真实标题");
  const settings = (await db.rows<Settings>("production_settings"))[0];
  const analysis = ruleAnalysis(title, summary, source.id !== "gwsoso", settings.weights);
  const rows = await db.insert<Candidate>("production_candidates", {
    source_id: source.id, url, title, summary, line: resourceLine(title), publisher: String(body.publisher || "").trim().slice(0, 120),
    published_date: String(body.published_date || "").slice(0, 50), ...analysis
  }, true);
  const item = rows[0] || (await db.rows<Candidate>("production_candidates", { url: "eq." + url }))[0];
  if (!item) throw new Error("候选保存失败");
  if (rows.length) await db.insert("production_events", { candidate_id: item.id, actor_id: actor, action: "manual_import", detail: { url, title, summary } });
  await db.insert("production_tasks", { dedupe_key: "analyze:" + item.id + ":" + item.revision, kind: "analyze", payload: { candidate_id: item.id } }, true);
  return item;
}
export async function prepareMaterial(db: ProductionDb, body: Record<string, unknown>, actor: string) {
  const source = String(body.content || "").replace(/\r\n?/g, "\n").trim();
  if (source.length > 100_000) throw new Error("资料内容不能超过 10 万字");
  const lines = source.split("\n");
  const firstLine = lines.findIndex((line) => line.trim());
  const title = cleanMaterialTitle(cleanMaterialText(firstLine >= 0 ? lines[firstLine] : "").replace(/^(?:资料)?标题[：:]/, ""));
  const content = firstLine >= 0 ? cleanMaterialText(lines.slice(firstLine + 1).join("\n")) : "";
  if (title.length < 2 || title.length > 180) throw new Error("第一行须填写 2 到 180 个字的资料标题");
  if (!content) throw new Error("请从标题下一行开始填写资料正文");
  const baseSummary = content.replace(/\n+/g, " ").slice(0, 500);
  const settings = (await db.rows<Settings>("production_settings"))[0];
  const analysis = ruleAnalysis(title + " " + baseSummary, baseSummary, false, settings.weights);
  const topics = await listTopics();
  const baseTopic = topics.includes(analysis.topic) ? analysis.topic : topics.includes("支部建设") ? "支部建设" : "";
  if (!baseTopic) throw new Error("专题配置不可用，请先在专题管理中配置");
  const review = await reviewPreparedMaterialWithDeepSeek(db, {
    title, content, topics,
    fallbackForm: {
      topic: baseTopic, summary: baseSummary, tags: analysis.tags.join("、"), stage: "", scenarios: "",
      policyBasis: "", notices: "", faq: "", note: "", previous: "", next: "",
      organizationLevels: "", workSections: "", workItems: ""
    }
  });
  const topic = topics.includes(review.form.topic) ? review.form.topic : baseTopic;
  const summary = review.form.summary || baseSummary;
  const tags = review.form.tags.split(/[,，、\n]/).map((tag) => tag.trim()).filter(Boolean).slice(0, 8);

  const fileTitle = title.startsWith("【小宣资料库】") ? title : "【小宣资料库】" + title;
  const buffer = await createProductionDocument(title, content);
  const stored = randomUUID() + ".docx";
  const filePath = path.join(privateRoot, stored);
  await mkdir(privateRoot, { recursive: true });
  await writeFile(filePath, buffer, { flag: "wx" });
  let saved = false;
  try {
    // This built-in source is also ensured at runtime for databases migrated before direct entry existed.
    await db.insert("production_sources", {
      id: "xiaoxuan-manual-files", name: "宣知原创录入", hosts: [], seeds: [], mode: "manual", enabled: false,
      access_evidence: "管理员直接录入原创资料，不访问外部网站", access_checked_at: null
    }, true);
    const rows = await db.insert<Candidate>("production_candidates", {
      source_id: "xiaoxuan-manual-files", url: "manual:" + randomUUID(), title,
      line: "material", rights: "original", rights_evidence: "管理员在资料生产中心直接录入原创正文并生成 Word 待审件。",
      ...analysis, topic, tags, summary, analysis: review.analysis, analysis_method: review.analysis_method,
      content_hash: createHash("sha256").update(buffer).digest("hex"),
      staged_file: {
        name: fileTitle.slice(0, 170) + ".docx", path: stored, sha256: createHash("sha256").update(buffer).digest("hex"),
        form: review.form
      }
    });
    const item = rows[0];
    if (!item) throw new Error("待审资料保存失败");
    saved = true;
    await db.insert("production_events", {
      candidate_id: item.id, actor_id: actor, action: "manual_material_prepared",
      detail: { title, topic, fileName: item.staged_file?.name, revision: item.revision }
    });
    return item;
  } catch (error) {
    if (!saved) await unlink(filePath).catch(() => {});
    throw error;
  }
}
export async function deletePreparedMaterial(db: ProductionDb, id: string, revision: number, actor: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id) || !Number.isInteger(revision)) throw new Error("待审资料编号或版本无效");
  const item = await candidate(db, id);
  if (item.revision !== revision) throw new Error("revision_conflict");
  if (item.source_id !== "xiaoxuan-manual-files" || item.line !== "material" || item.status !== "pending" || !item.staged_file) {
    throw new Error("仅可删除尚未上传的待审资料");
  }
  if (!/^[0-9a-f-]{36}\.(docx?|xlsx?|pdf|pptx?)$/i.test(item.staged_file.path)) throw new Error("待审附件路径无效");
  await db.rpcOne("production_review", {
    p_id: item.id, p_revision: item.revision, p_actor: actor, p_action: "reject",
    p_confirm: { reason: "delete_prepared" }, p_changes: {}
  });
  let fileRemoved = true;
  try { await unlink(path.join(privateRoot, item.staged_file.path)); }
  catch (error) { fileRemoved = (error as NodeJS.ErrnoException).code === "ENOENT"; }
  return { id, fileRemoved };
}
export async function editCandidate(db: ProductionDb, item: Candidate, changes: Record<string, unknown>, actor: string) {
  const allowed = ["title", "summary", "publisher", "published_date", "category", "topic", "line", "rights", "rights_evidence", "policy_status", "policy_basis"];
  const clean: Record<string, string> = {};
  for (const key of allowed) {
    if (changes[key] === undefined) continue;
    if (typeof changes[key] !== "string") throw new Error("字段格式无效");
    clean[key] = key === "title" ? cleanMaterialTitle(changes[key]) : changes[key].trim();
    if (clean[key].length > (key === "title" ? 180 : key === "summary" ? 600 : 3000)) throw new Error("字段过长");
  }
  if (clean.title === "") throw new Error("标题不能为空");
  if (clean.category && !categories.some((row) => row[0] === clean.category)) throw new Error("任务分类无效");
  if (clean.topic && !(await listTopics()).includes(clean.topic)) throw new Error("请先在专题管理中配置该专题");
  return db.rpcOne<Candidate>("production_review", { p_id: item.id, p_revision: item.revision, p_actor: actor, p_action: "edit", p_changes: clean });
}
export async function stageFile(db: ProductionDb, item: Candidate, file: File, actor: string) {
  if (!file.size || file.size > 30 * 1024 * 1024) throw new Error("文件大小须在 30 MB 以内");
  const extension = path.extname(file.name).toLowerCase();
  if (![".doc", ".docx", ".xls", ".xlsx", ".pdf", ".ppt", ".pptx"].includes(extension)) throw new Error("仅支持 Word、Excel、PDF 和 PPT");
  const buffer = Buffer.from(await file.arrayBuffer());
  const stored = randomUUID() + extension;
  await mkdir(privateRoot, { recursive: true });
  await writeFile(path.join(privateRoot, stored), buffer, { flag: "wx" });
  return db.rpcOne<Candidate>("production_review", {
    p_id: item.id, p_revision: item.revision, p_actor: actor, p_action: "edit",
    p_changes: { staged_file: { name: file.name.slice(0, 180), path: stored, sha256: createHash("sha256").update(buffer).digest("hex") } }
  });
}
export async function publishCandidate(db: ProductionDb, id: string, revision: number, actor: string) {
  const item = await db.rpcOne<Candidate>("production_publish_claim", { p_id: id, p_revision: revision, p_actor: actor });
  if (item.status === "published") return { id, slug: item.material_slug, alreadyPublished: true };
  const slug = item.material_slug!;
  try {
    const topics = await listTopics();
    if (!topics.includes(item.topic)) throw new Error("专题不存在，请退回修改后重新审核");
    const existing = await getContentUnitBySlug(slug, { includeHidden: true });
    if (existing && existing.meta.source !== item.url) throw new Error("发布目标与候选来源不一致");
    {
      let file;
      if (item.line === "material") {
        if (!item.staged_file || !/^[0-9a-f-]{36}\.(docx?|xlsx?|pdf|pptx?)$/i.test(item.staged_file.path)) throw new Error("缺少合法暂存文件");
        const buffer = await readFile(path.join(privateRoot, item.staged_file.path));
        if (createHash("sha256").update(buffer).digest("hex") !== item.staged_file.sha256) throw new Error("文件内容已变化，请重新审核");
        file = { name: item.staged_file.name, buffer, fileSize: buffer.length, fileType: fileTypeFromName(item.staged_file.name) };
      }
      if (existing) {
        if (existing.meta.status === "published") throw new Error("节点仍公开，请先核验发布状态");
        await rename(existing.dir, path.join(path.dirname(existing.dir), ".production-archive-" + randomUUID()));
      }
      await createContentUnit({
        productionId: item.id, title: item.title, category: item.topic, topic: item.topic,
        tags: [item.category, ...item.tags], summary: item.summary,
        introduction: item.summary, source: item.url,
        author: item.rights === "original" ? "宣知" : item.publisher || "原始发布平台",
        policyBasis: item.line === "knowledge"
          ? "原始来源：" + item.url + "\n发布时间：" + (item.published_date || "原站未明确") + "\n制度核验：" + (item.policy_status === "verified" ? "已由管理员核验" : "待人工核实") + "\n" + item.policy_basis
          : item.policy_basis,
        note: item.line === "knowledge" ? "本页为资源索引，内容请以原始发布平台为准。" : item.rights === "original" ? "宣知原创实操资料。" : "授权资料。原始来源：" + item.url,
        status: "draft", isVip: item.line === "material", file
      });
    }
    const updated = await db.update<Candidate>("production_candidates", {
      id: "eq." + id, status: "eq.publishing", publish_token: "eq." + item.publish_token, revision: "eq." + revision
    }, { status: "published", updated_at: new Date().toISOString() });
    if (!updated.length) throw new Error("发布状态已改变，请刷新核验");
    if (!await updateContentUnitMeta(slug, { status: "published", hidden: false })) throw new Error("资料节点未找到");
    await db.insert("production_events", { candidate_id: id, actor_id: actor, action: "published", detail: { slug, revision, line: item.line } });
    return { id, slug };
  } catch (error) {
    const latest = await db.rows<Candidate>("production_candidates", { id: "eq." + id }).catch(() => []);
    if (latest[0]?.publish_token === item.publish_token) {
      await updateContentUnitMeta(slug, { status: "hidden", hidden: true }).catch(() => {});
      await db.update("production_candidates", { id: "eq." + id, publish_token: "eq." + item.publish_token }, { status: "approved", publish_token: null }).catch(() => {});
    }
    throw error;
  }
}
export async function withdrawCandidate(db: ProductionDb, item: Candidate, actor: string) {
  if (item.status !== "published" || !item.material_slug) throw new Error("仅能撤回已发布资料");
  if (!await updateContentUnitMeta(item.material_slug, { status: "hidden", hidden: true })) throw new Error("资料节点不存在");
  const updated = await db.update("production_candidates", { id: "eq." + item.id, status: "eq.published", revision: "eq." + item.revision }, {
    status: "deferred", revision: item.revision + 1, reviewed_revision: null, updated_at: new Date().toISOString()
  });
  if (!updated.length) throw new Error("资料已发生变化，请核验撤回状态");
  await db.insert("production_events", { candidate_id: item.id, actor_id: actor, action: "withdrawn", detail: { slug: item.material_slug } });
}

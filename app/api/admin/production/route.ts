import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireAdmin, withAuthCookies } from "@/lib/admin-auth";
import { listTopics } from "@/lib/topics";
import { candidate, deletePreparedMaterial, editCandidate, importResource, prepareMaterial, productionDb, productionError, publishCandidate, withdrawCandidate } from "@/lib/production/service";
import { categories, canonicalUrl, sourceHosts, type Candidate, type Settings, type Source } from "@/lib/production/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const statuses = ["pending", "returned", "deferred", "rejected", "approved", "publishing", "published"];

export async function GET(request: Request) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;
  try {
    const db = productionDb(), params = new URL(request.url).searchParams;
    if (params.get("view") === "uploads") {
      const items = await db.rows<Candidate>("production_candidates", {
        source_id: "eq.xiaoxuan-manual-files", staged_file: "not.is.null", status: "in.(pending,publishing)",
        select: "id,title,topic,status,revision,staged_file", order: "discovered_at.desc,id.asc"
      });
      return withAuthCookies(check.session, NextResponse.json({ items: items.map(({ id, title, topic, status, revision, staged_file }) => ({
        id, title, topic, status, revision, fileName: staged_file?.name
      })) }, { headers: { "Cache-Control": "private, no-store" } }));
    }
    const id = params.get("id");
    if (id !== null) {
      if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
        return NextResponse.json({ error: "资料编号无效" }, { status: 400 });
      }
      const [items, topics, references] = await Promise.all([
        db.rows<Candidate>("production_candidates", { id: "eq." + id, limit: "1" }),
        listTopics(),
        db.rows("production_candidates", { line: "eq.knowledge", policy_status: "neq.outdated", select: "id,title,url", order: "title.asc", limit: "100" })
      ]);
      if (!items[0]) return NextResponse.json({ error: "未找到待审资料" }, { status: 404 });
      return withAuthCookies(check.session, NextResponse.json({ item: items[0], topics, references, categories }, { headers: { "Cache-Control": "private, no-store" } }));
    }
    const filters: Record<string, string> = { order: "score.desc,discovered_at.desc", limit: "50", offset: String(Math.max(0, Number(params.get("page")) || 0) * 50) };
    if (statuses.includes(params.get("status") || "")) filters.status = "eq." + params.get("status");
    if (params.get("source")) filters.source_id = "eq." + params.get("source")!.slice(0, 40);
    if (params.get("q")) filters.title = "ilike.*" + params.get("q")!.slice(0, 80) + "*";
    if (params.get("category")) filters.category = "eq." + params.get("category")!.slice(0, 50);
    if (params.get("score")) filters.score = "gte." + Math.min(100, Math.max(0, Number(params.get("score")) || 0));
    if (/^\d{4}-\d{2}-\d{2}$/.test(params.get("from") || "")) filters.discovered_at = "gte." + params.get("from") + "T00:00:00+08:00";
    filters.line = params.get("line") === "knowledge" ? "eq.knowledge" : "eq.material";
    if (params.get("view") === "items") {
      const items = await db.rows<Candidate>("production_candidates", filters);
      return withAuthCookies(check.session, NextResponse.json({ items }, { headers: { "Cache-Control": "private, no-store" } }));
    }
    const [items, sources, settings, tasks, events, topics, references] = await Promise.all([
      db.rows<Candidate>("production_candidates", filters), db.rows<Source>("production_sources", { order: "id.asc" }),
      db.rows<Settings>("production_settings"), db.rows("production_tasks", { order: "created_at.desc", limit: "20" }),
      db.rows("production_events", { order: "id.desc", limit: "30" }), listTopics(),
      db.rows("production_candidates", { line: "eq.knowledge", policy_status: "neq.outdated", select: "id,title,url", order: "title.asc", limit: "100" })
    ]);
    return withAuthCookies(check.session, NextResponse.json({ items, sources, settings: settings[0], tasks, events, topics, categories, references, aiConfigured: Boolean(process.env.PRODUCTION_AI_API_KEY) }, { headers: { "Cache-Control": "private, no-store" } }));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "生产中心暂时不可用" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;
  const body = await request.json().catch(() => null);
  if (!body || typeof body.action !== "string") return NextResponse.json({ error: "请求格式无效" }, { status: 400 });
  const db = productionDb(), actor = check.session.user.id;
  try {
    if (body.action === "prepare") {
      return withAuthCookies(check.session, NextResponse.json({ item: await prepareMaterial(db, body, actor) }));
    }
    if (body.action === "delete_prepared") {
      return withAuthCookies(check.session, NextResponse.json({ item: await deletePreparedMaterial(db, String(body.id || ""), Number(body.revision), actor) }));
    }
    if (body.action === "import") {
      return withAuthCookies(check.session, NextResponse.json({ item: await importResource(db, body, actor) }));
    }
    if (body.action === "settings") {
      const values: Record<string, unknown> = {};
      if (typeof body.enabled === "boolean") values.enabled = body.enabled;
      for (const [key, min, max] of [["daily_requests", 1, 1000], ["daily_ai_calls", 0, 500]] as const) {
        if (body[key] !== undefined) {
          if (!Number.isInteger(body[key]) || body[key] < min || body[key] > max) throw new Error("预算超出允许范围");
          values[key] = body[key];
        }
      }
      if (body.weights) {
        const keys = ["authority", "practicality", "recency", "completeness"];
        if (keys.some((key) => !Number.isFinite(body.weights[key]) || body.weights[key] < 0 || body.weights[key] > 100) || keys.reduce((sum, key) => sum + body.weights[key], 0) !== 100) throw new Error("四项权重合计必须为100");
        values.weights = Object.fromEntries(keys.map((key) => [key, body.weights[key]]));
      }
      await db.update("production_settings", { id: "eq.true" }, values);
      await db.insert("production_events", { actor_id: actor, action: "settings_changed", detail: values });
    } else if (body.action === "source") {
      const source = (await db.rows<Source>("production_sources", { id: "eq." + String(body.source_id) }))[0];
      if (!source || !["manual", "public_metadata"].includes(body.mode) || typeof body.enabled !== "boolean") throw new Error("来源配置无效");
      if (body.mode === "public_metadata" && (!body.accessConfirmed || String(body.access_evidence || "").trim().length < 10)) throw new Error("请确认并记录自动访问条件");
      if (source.id === "gwsoso" && body.mode !== "manual") throw new Error("公文搜当前仅支持人工元数据导入，自动接入需另行核验");
      const seeds = Array.isArray(body.seeds) ? body.seeds.slice(0, 5).map((url: string) => canonicalUrl(url, source.hosts.filter((host) => sourceHosts.includes(host)))) : source.seeds;
      await db.update("production_sources", { id: "eq." + source.id }, { mode: body.mode, enabled: Boolean(body.enabled), seeds,
        access_evidence: String(body.access_evidence || "").slice(0, 2000), access_checked_at: body.accessConfirmed ? new Date().toISOString() : null });
      await db.insert("production_events", { actor_id: actor, action: "source_changed", detail: { source_id: source.id, mode: body.mode, enabled: Boolean(body.enabled) } });
    } else if (body.action === "retry_task") {
      if (!/^[0-9a-f-]{36}$/i.test(String(body.task_id))) throw new Error("任务编号无效");
      const changed = await db.update("production_tasks", { id: "eq." + body.task_id, status: "in.(failed,paused)" }, {
        status: "pending", attempts: 0, available_at: new Date().toISOString(), lease_token: null, last_error: ""
      });
      if (!changed.length) throw new Error("仅能重新排队失败或已暂停的任务");
      await db.insert("production_events", { task_id: body.task_id, actor_id: actor, action: "task_requeued" });
    } else if (body.action === "enqueue") {
      const source = (await db.rows<Source>("production_sources", { id: "eq." + String(body.source_id) }))[0];
      if (!source?.enabled || source.mode !== "public_metadata" || !source.access_checked_at) throw new Error("请先核验并启用自动来源");
      await db.insert("production_tasks", { dedupe_key: "manual:" + crypto.randomUUID(), kind: "discover", payload: { source_id: source.id } });
    } else {
      const items = Array.isArray(body.items) ? body.items : [];
      if (!items.length || items.length > 10) throw new Error("每次请选择1到10条候选");
      if (items.some((item: { id?: unknown; revision?: unknown } | null) => !item || typeof item.id !== "string" || !/^[0-9a-f-]{36}$/i.test(item.id) || !Number.isInteger(item.revision) || Number(item.revision) < 1)) throw new Error("候选编号或版本无效");
      if (body.action === "edit" && items.length !== 1) throw new Error("逐条编辑后重新审核");
      const results = [];
      for (const input of items) {
        try {
          const item = await candidate(db, String(input.id));
          if (item.revision !== input.revision) throw new Error("资料已更新，请刷新后重新审核");
          if (body.action === "reanalyze") {
            if (!["pending", "returned"].includes(item.status)) throw new Error("仅能重新处理待审核或已退回资料");
            await db.insert("production_tasks", { dedupe_key: "reanalyze:" + crypto.randomUUID(), kind: "analyze", payload: { candidate_id: item.id } });
            results.push({ id: item.id, ok: true });
          } else if (body.action === "publish") {
            if (item.line === "knowledge") throw new Error("制度原文仅可引用，不能单独入库");
            results.push({ ...await publishCandidate(db, item.id, item.revision, actor), ok: true });
          } else if (body.action === "withdraw") {
            await withdrawCandidate(db, item, actor); results.push({ id: item.id, slug: item.material_slug, ok: true });
          } else if (body.action === "edit") {
            results.push({ id: item.id, ok: true, item: await editCandidate(db, item, body.changes || {}, actor) });
          } else {
            if (!["approve", "return", "defer", "reject"].includes(body.action)) throw new Error("审核动作无效");
            if (body.action === "approve" && item.line === "material" && items.length !== 1) throw new Error("付费实操资料须逐份确认关键事项");
            await db.rpc("production_review", { p_id: item.id, p_revision: item.revision, p_actor: actor, p_action: body.action, p_confirm: body.confirm || {} });
            results.push({ id: item.id, ok: true });
          }
        } catch (error) { results.push({ id: input.id, ok: false, error: productionError(error) }); }
      }
      for (const value of ["/library", "/library/materials"]) revalidatePath(value);
      for (const item of results) if ("slug" in item && item.slug) {
        revalidatePath("/materials/" + item.slug);
        revalidatePath("/api/content-units/" + item.slug);
      }
      return withAuthCookies(check.session, NextResponse.json({ results }));
    }
    return withAuthCookies(check.session, NextResponse.json({ ok: true }));
  } catch (error) {
    return NextResponse.json({ error: productionError(error) }, { status: 400 });
  }
}

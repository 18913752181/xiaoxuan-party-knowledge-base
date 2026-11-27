import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { ProductionDb } from "./db";
import { canonicalUrl, type Candidate, type Settings, type Source, type Task } from "./types";
import { extractLinks, extractMetadata, titleSimilarity } from "./extract";
import { fetchMetadataPage } from "./net";
import { analyzeResource } from "./analyze";

const db = new ProductionDb();
async function event(task: Task, action: string, detail: unknown, candidateId?: string) {
  await db.insert("production_events", { task_id: task.id, candidate_id: candidateId, action, detail });
}
async function heartbeat(task: Task) {
  const rows = await db.update("production_tasks", { id: "eq." + task.id, lease_token: "eq." + task.lease_token, status: "eq.running" }, {
    lease_until: new Date(Date.now() + 15 * 60_000).toISOString()
  });
  if (!rows.length) throw new Error("任务租约已转移");
}
async function sourceOf(id: string) {
  const source = (await db.rows<Source>("production_sources", { id: "eq." + id }))[0];
  if (!source) throw new Error("来源不存在");
  return source;
}
async function candidateOf(id: string) {
  const candidate = (await db.rows<Candidate>("production_candidates", { id: "eq." + id }))[0];
  if (!candidate) throw new Error("候选不存在");
  return candidate;
}
async function existingMaterialTitles() {
  const titles: Array<{ title: string; slug: string }> = [];
  const root = path.join(process.cwd(), "content");
  for (const category of await readdir(root, { withFileTypes: true })) {
    if (!category.isDirectory()) continue;
    const folder = path.join(root, category.name);
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      try {
        const meta = JSON.parse(await readFile(path.join(folder, entry.name, "meta.json"), "utf8"));
        if (typeof meta.title === "string" && typeof meta.slug === "string") titles.push({ title: meta.title, slug: meta.slug });
      } catch { /* An incomplete legacy folder is not a duplicate target. */ }
    }
  }
  return titles;
}
async function addDiscovered(task: Task, source: Source, url: string, title: string) {
  const inserted = await db.insert<Candidate>("production_candidates", { source_id: source.id, url, title }, true);
  const item = inserted[0] || (await db.rows<Candidate>("production_candidates", { url: "eq." + url }))[0];
  if (item && item.status === "pending" && !Object.keys(item.scores).length) {
    await db.insert("production_tasks", { dedupe_key: "analyze:" + item.id + ":" + item.revision, kind: "analyze", payload: { candidate_id: item.id } }, true);
  }
  if (inserted[0]) await event(task, "discovered", { url, title }, inserted[0].id);
}
async function runTask(task: Task, settings: Settings) {
  if (task.kind === "discover") {
    const source = await sourceOf(task.payload.source_id || "");
    if (!source.enabled || source.mode !== "public_metadata") throw new Error("来源已暂停或仅允许人工导入");
    const pending = task.payload.queue ? [...task.payload.queue] : [...source.seeds];
    const seen = new Set<string>(task.payload.visited || []);
    while (pending.length && seen.size < source.max_pages) {
      await heartbeat(task);
      const next = canonicalUrl(pending.shift()!, source.hosts);
      if (seen.has(next)) continue;
      seen.add(next);
      const page = await fetchMetadataPage(next, source, () => db.rpc<boolean>("production_reserve", { p_kind: "request" }));
      const links = extractLinks(page.html, page.url, source.hosts);
      for (const link of links.slice(0, 50)) {
        await addDiscovered(task, source, link.url, link.title);
        if (pending.length < source.max_pages * 2 && !seen.has(link.url)) pending.push(link.url);
      }
      await event(task, "page_processed", { url: page.url, links: links.length });
      const checkpoint = await db.update("production_tasks", { id: "eq." + task.id, lease_token: "eq." + task.lease_token, status: "eq.running" }, {
        payload: { source_id: source.id, queue: pending, visited: Array.from(seen) }
      });
      if (!checkpoint.length) throw new Error("任务租约已转移");
    }
  } else if (task.kind === "analyze") {
    const candidate = await candidateOf(task.payload.candidate_id || "");
    if (!["pending", "returned"].includes(candidate.status)) return;
    const source = await sourceOf(candidate.source_id);
    let metadata = { title: candidate.title, summary: candidate.summary, publisher: candidate.publisher, published_date: candidate.published_date, file_type: candidate.file_type, content_hash: candidate.content_hash };
    if (source.mode === "public_metadata" && source.enabled) {
      const page = await fetchMetadataPage(candidate.url, source, () => db.rpc<boolean>("production_reserve", { p_kind: "request" }));
      metadata = extractMetadata(page.html, candidate.url);
      if (!metadata.title) throw new Error("未能读取真实标题");
    }
    const existing = await db.rows<Pick<Candidate, "id" | "title" | "content_hash">>("production_candidates", { select: "id,title,content_hash", id: "neq." + candidate.id, limit: "1000", order: "discovered_at.desc" });
    const materialTitles = await existingMaterialTitles();
    const comparisons = [
      ...existing.map((item) => ({ ref: "candidate:" + item.id, title: item.title })),
      ...materialTitles.map((item) => ({ ref: "material:" + item.slug, title: item.title }))
    ].sort((a, b) => titleSimilarity(b.title, metadata.title) - titleSimilarity(a.title, metadata.title)).slice(0, 5);
    const result = await analyzeResource(db, { ...metadata, source_id: source.id, url: candidate.url }, settings, comparisons);
    await heartbeat(task);
    const same = existing.find((item) => (metadata.content_hash && item.content_hash === metadata.content_hash) || titleSimilarity(item.title, metadata.title) >= 0.8);
    const material = materialTitles.find((item) => titleSimilarity(item.title, metadata.title) >= 0.8);
    const changed = await db.update<Candidate>("production_candidates", { id: "eq." + candidate.id, revision: "eq." + candidate.revision, status: "in.(pending,returned)" }, {
      ...metadata, ...result, duplicate_of: same ? "candidate:" + same.id : material ? "material:" + material.slug : result.duplicate_of,
      revision: candidate.revision + 1, updated_at: new Date().toISOString(), status: "pending", reviewed_revision: null
    });
    await event(task, changed.length ? "analyzed" : "analysis_discarded_revision_changed", { method: result.analysis_method, before: { title: candidate.title, summary: candidate.summary, content_hash: candidate.content_hash }, after: { ...metadata, ...result } }, candidate.id);
  } else if (task.kind === "monitor") {
    const enabled = await db.rows<Source>("production_sources", { enabled: "eq.true", mode: "eq.public_metadata" });
    if (!enabled.length) return;
    const published = await db.rows<Candidate>("production_candidates", { status: "eq.published", source_id: "in.(" + enabled.map((source) => source.id).join(",") + ")", order: "updated_at.asc", limit: "5" });
    for (const candidate of published) {
      await heartbeat(task);
      const source = await sourceOf(candidate.source_id);
      if (source.mode === "manual" || !source.enabled) continue;
      try {
        const page = await fetchMetadataPage(candidate.url, source, () => db.rpc<boolean>("production_reserve", { p_kind: "request" }));
        const metadata = extractMetadata(page.html, candidate.url);
        const changed = candidate.content_hash && metadata.content_hash !== candidate.content_hash;
        await event(task, changed ? "source_changed_review_required" : "source_checked", { url: candidate.url }, candidate.id);
      } catch (error) {
        await event(task, "source_unavailable_review_required", { error: error instanceof Error ? error.message : "未知错误" }, candidate.id);
      }
      await db.update("production_candidates", { id: "eq." + candidate.id }, { updated_at: new Date().toISOString() });
    }
  } else if (task.kind === "weekly") {
    const rows = await db.rows<Pick<Candidate, "id" | "title" | "category" | "score">>("production_candidates", {
      select: "id,title,category,score", status: "eq.pending", order: "score.desc", limit: "100"
    });
    await event(task, "weekly_review_queue", { priority_count: rows.length, candidate_ids: rows.map((row) => row.id), categories: rows.reduce<Record<string, number>>((counts, row) => ({ ...counts, [row.category]: (counts[row.category] || 0) + 1 }), {}) });
  }
}

async function tick() {
  await db.rpc("production_schedule");
  const task = (await db.rpc<Task[]>("production_claim"))[0];
  if (!task) return;
  try {
    const settings = (await db.rows<Settings>("production_settings"))[0];
    await runTask(task, settings);
    await db.update("production_tasks", { id: "eq." + task.id, lease_token: "eq." + task.lease_token, status: "eq.running" }, {
      status: "done", lease_until: null, finished_at: new Date().toISOString(), last_error: ""
    });
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 250) : "任务失败";
    await event(task, "task_failed", { error: message, attempt: task.attempts });
    const budgetOrPause = /预算|系统已暂停/.test(message);
    const paused = budgetOrPause && !(await db.rows<Settings>("production_settings"))[0]?.enabled;
    const nextDay = new Date(Date.now() + 8 * 60 * 60_000);
    nextDay.setUTCHours(24, 0, 0, 0);
    const budgetResumeAt = paused ? Date.now() : nextDay.getTime() - 8 * 60 * 60_000;
    const retryAt = budgetOrPause ? budgetResumeAt : Date.now() + task.attempts * 60_000;
    await db.update("production_tasks", { id: "eq." + task.id, lease_token: "eq." + task.lease_token, status: "eq.running" }, {
      status: budgetOrPause || task.attempts < 3 ? "pending" : "failed", last_error: message, lease_until: null,
      attempts: budgetOrPause ? Math.max(0, task.attempts - 1) : task.attempts,
      available_at: new Date(retryAt).toISOString()
    });
  }
}
async function main() {
  do {
    try { await tick(); } catch (error) { console.error("[production-worker]", error instanceof Error ? error.message : "任务调度失败"); }
    if (process.argv.includes("--once")) break;
    await new Promise((resolve) => setTimeout(resolve, 30_000));
  } while (true);
}
void main();

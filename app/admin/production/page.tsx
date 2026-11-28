"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Candidate, Source, Settings } from "@/lib/production/types";

type Data = {
  items: Candidate[]; sources: Source[]; settings: Settings; topics: string[]; categories: string[][];
  tasks: Array<{ id: string; kind: string; status: string; attempts: number; last_error: string }>;
  events: Array<{ id: number; action: string; candidate_id: string | null; detail: unknown; created_at: string }>;
  aiConfigured: boolean;
  references: Array<{ id: string; title: string; url: string }>;
};
const statusText: Record<string, string> = { pending: "待审核", approved: "已审核", returned: "退回处理", deferred: "暂缓", rejected: "不采用", publishing: "发布处理中", published: "已发布" };
const field = "min-h-11 w-full rounded-lg border border-[#ddd7cb] bg-white px-3 py-2 text-sm";
const button = "min-h-11 rounded-lg border border-[#ddd7cb] bg-white px-4 py-2 text-sm disabled:opacity-40";
type Send = (body: Record<string, unknown>) => Promise<void>;

export default function ProductionPage() {
  const [data, setData] = useState<Data | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [filters, setFilters] = useState({ line: "material", status: "pending", source: "", q: "", category: "", score: "", from: "", page: "0" });
  const [selected, setSelected] = useState<string[]>([]);
  const [version, setVersion] = useState(0);
  const loadedVersion = useRef(-1);
  useEffect(() => {
    const controller = new AbortController();
    setSelected([]);
    const itemsOnly = loadedVersion.current === version;
    const params = new URLSearchParams(filters);
    if (itemsOnly) params.set("view", "items");
    const timer = setTimeout(() => { void fetch("/api/admin/production?" + params, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const next = await response.json();
        if (!response.ok) throw Error(next.error || "读取失败");
        if (controller.signal.aborted) return;
        setData((current) => itemsOnly && current ? { ...current, items: next.items } : next);
        loadedVersion.current = version;
      })
      .catch((error) => { if (!controller.signal.aborted) setMessage(error.message); });
    }, filters.q ? 300 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [filters, version]);
  const send: Send = async (body) => {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/admin/production", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "操作失败");
      const errors = (result.results || []).filter((item: { ok: boolean }) => !item.ok);
      setMessage(errors.length ? errors.map((item: { error: string }) => item.error).join("；") : "已保存");
      setVersion((value) => value + 1);
    } catch (error) { setMessage(error instanceof Error ? error.message : "操作失败"); }
    finally { setBusy(false); }
  };
  function setFilter(key: keyof typeof filters, value: string) {
    setFilters((current) => ({ ...current, [key]: value, page: key === "page" ? value : "0" }));
  }
  const chosen = data?.items.filter((item) => selected.includes(item.id)).map(({ id, revision }) => ({ id, revision })) || [];
  return <main className="min-h-screen bg-[#f7f4ed] px-4 py-8 text-[#303731] sm:px-6">
    <div className="mx-auto max-w-6xl">
      <Link href="/admin" className="text-sm text-[#6f8f7e]">返回后台</Link>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold">资料生产中心</h1>
        <button className={button} onClick={() => setVersion((v) => v + 1)}>刷新</button>
      </div>
      {message ? <p role="status" className="mt-4 rounded-lg bg-white p-4 text-sm">{message}</p> : null}
      {!data ? <p className="mt-6 text-sm">正在读取生产中心…</p> : <>
        <p className="mt-3 text-sm text-[#717b75]">
          {data.settings.enabled ? "任务运行已启用" : "任务已暂停"} · {data.aiConfigured ? "AI 已配置" : "当前使用规则初筛，AI 未配置"}
        </p>
        <details className="mt-6 rounded-xl border border-[#e4ded2] bg-white p-4">
          <summary className="cursor-pointer font-semibold">导入资源链接</summary>
          <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(event) => {
            event.preventDefault(); const form = new FormData(event.currentTarget);
            void send({ action: "import", source_id: form.get("source_id"), url: form.get("url"), title: form.get("title"), summary: form.get("summary"), publisher: form.get("publisher"), published_date: form.get("published_date") });
          }}>
            <label className="text-sm">来源<select name="source_id" className={field}>{data.sources.map((source) => <option key={source.id} value={source.id}>{source.name}</option>)}</select></label>
            <label className="text-sm">原始链接<input name="url" type="url" required className={field} /></label>
            <label className="text-sm">真实标题<input name="title" required maxLength={180} className={field} /></label>
            <label className="text-sm">发布机构<input name="publisher" maxLength={120} placeholder="原站未明确时留空" className={field} /></label>
            <label className="text-sm">原站发布时间<input name="published_date" placeholder="未明确时留空" className={field} /></label>
            <label className="text-sm sm:col-span-2">元数据简介<textarea name="summary" maxLength={500} rows={3} className={field} /></label>
            <button className={button} disabled={busy}>保存到候选区</button>
          </form>
        </details>
        <section className="mt-7" aria-label="候选资源审核">
          <h2 className="text-xl font-semibold">候选资源</h2>
          <div className="mt-3 flex gap-2">
            <button className={button} aria-pressed={filters.line === "material"} onClick={() => setFilter("line", "material")}>党建实务</button>
            <button className={button} aria-pressed={filters.line === "knowledge"} onClick={() => setFilter("line", "knowledge")}>制度依据</button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <label className="text-xs">状态<select className={field} value={filters.status} onChange={(e) => setFilter("status", e.target.value)}><option value="">全部</option>{Object.entries(statusText).map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select></label>
            <label className="text-xs">来源<select className={field} value={filters.source} onChange={(e) => setFilter("source", e.target.value)}><option value="">全部来源</option>{data.sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label className="text-xs">任务分类<select className={field} value={filters.category} onChange={(e) => setFilter("category", e.target.value)}><option value="">全部分类</option>{data.categories.map((row) => <option key={row[0]}>{row[0]}</option>)}</select></label>
            <label className="text-xs">最低评分<input type="number" min="0" max="100" className={field} value={filters.score} onChange={(e) => setFilter("score", e.target.value)} /></label>
            <label className="text-xs">发现日期起<input type="date" className={field} value={filters.from} onChange={(e) => setFilter("from", e.target.value)} /></label>
            <label className="text-xs">标题<input className={field} value={filters.q} onChange={(e) => setFilter("q", e.target.value)} /></label>
          </div>
          {chosen.length ? <div className="my-4 grid gap-3 rounded-lg bg-[#eee9de] p-4 text-sm">
            <p>已选择 {chosen.length} 条，每次最多处理 10 条</p>
            <div className="flex flex-wrap gap-2">
              {([["defer", "暂缓"], ["return", "退回"], ["reject", "不采用"], ["publish", "发布已审核资料"]] as const).filter(([action]) => action !== "publish" || filters.line === "material").map(([action, text]) => <button key={action} className={button} disabled={busy || (action === "publish" && data.items.some((item) => selected.includes(item.id) && item.status !== "approved"))} onClick={() => void send({ action, items: chosen })}>{text}</button>)}
            </div>
          </div> : null}
          <div className="mt-4 grid gap-3">
            {!data.items.length ? <p className="rounded-xl bg-white p-6 text-sm text-neutral-500">当前条件下没有候选资源</p> : null}
            {data.items.map((item) => <article key={item.id + ":" + item.revision} className="rounded-xl border border-[#e4ded2] bg-white p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <input type="checkbox" aria-label={"选择" + item.title} checked={selected.includes(item.id)} onChange={(e) => setSelected((ids) => e.target.checked ? [...ids, item.id] : ids.filter((id) => id !== item.id))} className="mt-2" />
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold">{item.title}</h3>
                  <p className="mt-2 text-xs text-neutral-500">{statusText[item.status]} · {item.category} · {item.score} 分 · {item.analysis_method === "ai" ? "AI 初筛" : "规则初筛"}</p>
                  <a href={item.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block break-all text-sm text-[#617d6c] underline">{data.sources.find((source) => source.id === item.source_id)?.name || item.source_id}原文</a>
                  <p className="mt-2 whitespace-pre-line text-sm leading-6">{item.summary || "原站简介未提供"}</p>
                  <p className="mt-2 text-sm text-neutral-500">{item.analysis}</p>
                  {item.duplicate_of ? <p className="mt-2 break-all text-sm text-[#8a6b50]">疑似重复或其他版本：{item.duplicate_of}</p> : null}
                  <CandidateEditor item={item} data={data} send={send} busy={busy} uploadDone={() => setVersion((v) => v + 1)} report={setMessage} />
                </div>
              </div>
            </article>)}
          </div>
          <div className="mt-4 flex items-center justify-between gap-3 text-sm">
            <button className={button} disabled={Number(filters.page) === 0} onClick={() => setFilter("page", String(Number(filters.page) - 1))}>上一页</button>
            <span>第 {Number(filters.page) + 1} 页</span>
            <button className={button} disabled={data.items.length < 50} onClick={() => setFilter("page", String(Number(filters.page) + 1))}>下一页</button>
          </div>
        </section>
        <details className="mt-8 rounded-xl border border-[#e4ded2] bg-white p-4">
          <summary className="cursor-pointer text-xl font-semibold">来源与运行设置</summary>
          <SettingsForm key={JSON.stringify(data.settings)} settings={data.settings} send={send} busy={busy} />
          <div className="mt-5 grid gap-4">{data.sources.map((source) => <SourceForm key={JSON.stringify(source)} source={source} send={send} busy={busy} />)}</div>
        </details>
        <section className="mt-8">
          <h2 className="text-xl font-semibold">任务与审核日志</h2>
          <div className="mt-3 grid gap-2 text-sm">{data.tasks.map((task) => <div key={task.id} className="rounded-lg bg-white p-3">
            <p>{task.kind} · {task.status} · 已尝试 {task.attempts} 次</p><p className="mt-1 text-[#8a6b50]">{task.last_error}</p>
            {task.status === "failed" ? <button className={button} disabled={busy} onClick={() => void send({ action: "retry_task", task_id: task.id })}>重新排队</button> : null}
          </div>)}</div>
          <div className="mt-4 grid gap-2">{data.events.map((event) => <details key={event.id} className="rounded-lg bg-white p-3 text-xs">
            <summary className="cursor-pointer">{new Date(event.created_at).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })} · {event.action}</summary>
            <pre className="mt-2 whitespace-pre-wrap break-all">{JSON.stringify(event.detail, null, 2)}</pre>
          </details>)}</div>
        </section>
      </>}
    </div>
  </main>;
}

function CandidateEditor({ item, data, send, busy, uploadDone, report }: { item: Candidate; data: Data; send: Send; busy: boolean; uploadDone: () => void; report: (text: string) => void }) {
  const [confirm, setConfirm] = useState({ content: false, rights: false, policy: false, duplicate: false });
  const [uploading, setUploading] = useState(false);
  const [policyBasis, setPolicyBasis] = useState(item.policy_basis);
  const frozen = ["published", "publishing"].includes(item.status);
  const entry = [{ id: item.id, revision: item.revision }];
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setUploading(true);
    try {
      const form = new FormData(event.currentTarget); form.set("revision", String(item.revision));
      const response = await fetch("/api/admin/production/" + item.id + "/file", { method: "POST", body: form });
      const next = await response.json(); if (!response.ok) throw Error(next.error);
      uploadDone();
    } catch (error) { report(error instanceof Error ? error.message : "上传失败"); }
    finally { setUploading(false); }
  }
  return <details className="mt-3 border-t border-[#eee8df] pt-3">
    <summary className="cursor-pointer text-sm font-medium">编辑与审核</summary>
    <p className="mt-3 text-xs text-neutral-500">原站发布时间：{item.published_date || "未明确"} · 制度核验时间：{item.policy_checked_at || "尚未核验"} · 版本 {item.revision}</p>
    <pre className="mt-2 whitespace-pre-wrap text-xs">评分 {JSON.stringify(item.scores)}</pre>
    <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      void send({ action: "edit", items: entry, changes: Object.fromEntries(form) });
    }}>
      <label className="text-sm sm:col-span-2">标题<input name="title" defaultValue={item.title} required maxLength={180} disabled={frozen} className={field} /></label>
      <label className="text-sm">发布机构<input name="publisher" defaultValue={item.publisher} maxLength={120} disabled={frozen} className={field} /></label>
      <label className="text-sm">原站发布时间<input name="published_date" defaultValue={item.published_date} maxLength={50} disabled={frozen} className={field} /></label>
      <label className="text-sm">任务分类<select name="category" defaultValue={item.category} disabled={frozen} className={field}>{data.categories.map((row) => <option key={row[0]}>{row[0]}</option>)}</select></label>
      <label className="text-sm">入库专题<select name="topic" defaultValue={item.topic} disabled={frozen} className={field}>{data.topics.map((topic) => <option key={topic}>{topic}</option>)}</select></label>
      <label className="text-sm">用途<select name="line" defaultValue={item.line} disabled={frozen} className={field}><option value="knowledge">制度依据（仅引用）</option><option value="material">党建实务资料</option></select></label>
      <label className="text-sm">使用权限<select name="rights" defaultValue={item.rights} disabled={frozen} className={field}><option value="unknown">待确认</option><option value="index_only">仅索引和链接</option><option value="original">宣知原创</option><option value="commercial_licensed">有商业授权</option></select></label>
      <label className="text-sm sm:col-span-2">审核后的简介<textarea name="summary" defaultValue={item.summary} disabled={frozen} maxLength={600} rows={3} className={field} /></label>
      <label className="text-sm sm:col-span-2">授权证明或原创制作记录<textarea name="rights_evidence" defaultValue={item.rights_evidence} disabled={frozen} rows={2} className={field} /></label>
      <label className="text-sm">制度状态<select name="policy_status" defaultValue={item.policy_status} disabled={frozen} className={field}><option value="unverified">待人工核实</option><option value="verified">已核验现行依据</option><option value="outdated">疑似失效/已修订</option></select></label>
      {item.line === "material" ? <label className="text-sm sm:col-span-2">插入制度原文<select className={field} value="" disabled={frozen} onChange={(event) => {
        const reference = data.references.find((entry) => entry.id === event.target.value);
        if (reference) setPolicyBasis((current) => {
          const link = reference.title.replace(/[|｜；;]/g, " ") + "｜" + reference.url;
          return current.split("\n").includes(link) ? current : [current.trim(), link].filter(Boolean).join("\n");
        });
      }}><option value="">选择制度名称</option>{data.references.map((reference) => <option key={reference.id} value={reference.id}>{reference.title}</option>)}</select></label> : null}
      <label className="text-sm sm:col-span-2">制度依据及官方原文链接<textarea name="policy_basis" value={policyBasis} onChange={(event) => setPolicyBasis(event.target.value)} disabled={frozen} rows={3} className={field} /></label>
      {!frozen ? <button className={button} disabled={busy}>保存修改并重新审核</button> : null}
    </form>
    {item.staged_file ? <a href={"/api/admin/production/" + item.id + "/file"} className="mt-3 inline-block text-sm underline">下载待审核附件：{item.staged_file.name}</a> : null}
    {!frozen ? <form className="mt-4 flex flex-wrap items-center gap-3" onSubmit={upload}>
      <label className="text-sm">上传已合法取得的文件<input type="file" name="file" required accept=".doc,.docx,.xls,.xlsx,.pdf,.ppt,.pptx" className="mt-2 block max-w-full text-sm" /></label>
      <button className={button} disabled={uploading || busy}>{uploading ? "上传中…" : "保存私有附件"}</button>
    </form> : null}
    {!frozen ? <div className="mt-4 grid gap-2 text-sm">
      {(["content", "rights", "policy", "duplicate"] as const).map((key) => <label key={key}><input type="checkbox" checked={confirm[key]} onChange={(e) => setConfirm((c) => ({ ...c, [key]: e.target.checked }))} /> {({ content: "已逐项核对内容质量与来源", rights: "已核对发布范围及授权证据", policy: "已核验关键内容和现行制度依据", duplicate: "已确认重复提示及不同版本关系" })[key]}</label>)}
    </div> : null}
    <div className="mt-4 flex flex-wrap gap-2">
      {!frozen && item.line === "material" ? <button className={button} disabled={busy || !confirm.content || !confirm.rights} onClick={() => void send({ action: "approve", items: entry, confirm })}>审核通过</button> : null}
      {["pending", "returned"].includes(item.status) ? <button className={button} disabled={busy} onClick={() => void send({ action: "reanalyze", items: entry })}>重新初筛</button> : null}
      {item.line === "material" && ["approved", "publishing"].includes(item.status) ? <button className={button} disabled={busy} onClick={() => void send({ action: "publish", items: entry })}>{item.status === "publishing" ? "重试中断发布" : "发布入库"}</button> : null}
      {item.status === "published" ? <>
        <Link href={"/materials/" + item.material_slug} className={button}>查看发布页</Link>
        <button className={button} disabled={busy} onClick={() => void send({ action: "withdraw", items: entry })}>撤回并暂停下载</button>
      </> : null}
      {!frozen ? (["return", "defer", "reject"] as const).map((action) => <button key={action} className={button} disabled={busy} onClick={() => void send({ action, items: entry })}>{{ return: "退回", defer: "暂缓", reject: "不采用" }[action]}</button>) : null}
    </div>
  </details>;
}
function SettingsForm({ settings, send, busy }: { settings: Settings; send: Send; busy: boolean }) {
  return <form className="mt-4 grid gap-3 sm:grid-cols-3" onSubmit={(event) => {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const weights = Object.fromEntries(["authority", "practicality", "recency", "completeness"].map((key) => [key, Number(form.get(key))]));
    void send({ action: "settings", enabled: form.get("enabled") === "on", daily_requests: Number(form.get("daily_requests")), daily_ai_calls: Number(form.get("daily_ai_calls")), weights });
  }}>
    <label className="text-sm"><input type="checkbox" name="enabled" defaultChecked={settings.enabled} /> 启用独立 worker 任务</label>
    <label className="text-sm">每天网络请求上限<input name="daily_requests" type="number" min="1" max="1000" defaultValue={settings.daily_requests} className={field} /></label>
    <label className="text-sm">每天 AI 调用上限<input name="daily_ai_calls" type="number" min="0" max="500" defaultValue={settings.daily_ai_calls} className={field} /></label>
    {(["authority", "practicality", "recency", "completeness"] as const).map((key) => <label key={key} className="text-sm">{{ authority: "权威性权重", practicality: "实用性权重", recency: "时效性权重", completeness: "完整性权重" }[key]}<input type="number" min="0" max="100" name={key} defaultValue={settings.weights[key]} className={field} /></label>)}
    <button className={button} disabled={busy}>保存运行设置</button>
  </form>;
}
function SourceForm({ source, send, busy }: { source: Source; send: Send; busy: boolean }) {
  return <details className="border-t border-[#eee8df] pt-3">
    <summary className="cursor-pointer text-sm font-semibold">{source.name} · {source.mode === "manual" ? "人工导入" : "公开元数据"} · {source.enabled ? "启用" : "暂停"}</summary>
    <form className="mt-3 grid gap-3" onSubmit={(event) => {
      event.preventDefault(); const form = new FormData(event.currentTarget);
      void send({ action: "source", source_id: source.id, enabled: form.get("enabled") === "on", mode: form.get("mode"),
        accessConfirmed: form.get("confirmed") === "on", access_evidence: form.get("evidence"), seeds: String(form.get("seeds")).split("\n").map((s) => s.trim()).filter(Boolean) });
    }}>
      <label className="text-sm">接入方式<select name="mode" defaultValue={source.mode} className={field}><option value="manual">人工导入链接和元数据</option>{source.id !== "gwsoso" ? <option value="public_metadata">公开页面元数据发现</option> : null}</select></label>
      <label className="text-sm">发现入口<textarea name="seeds" defaultValue={source.seeds.join("\n")} rows={2} className={field} /></label>
      <label className="text-sm">访问条件核验记录<textarea name="evidence" defaultValue={source.access_evidence} rows={2} className={field} /></label>
      <label className="text-sm"><input name="confirmed" type="checkbox" defaultChecked={Boolean(source.access_checked_at)} /> 已确认自动访问条件；商业授权另行核验</label>
      <label className="text-sm"><input name="enabled" type="checkbox" defaultChecked={source.enabled} /> 启用此来源</label>
      <div className="flex flex-wrap gap-2"><button className={button} disabled={busy}>保存来源</button><button type="button" className={button} disabled={busy || source.mode === "manual" || !source.enabled} onClick={() => void send({ action: "enqueue", source_id: source.id })}>排队发现资源</button></div>
    </form>
  </details>;
}

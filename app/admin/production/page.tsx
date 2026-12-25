"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";

type Draft = { id: string; title: string; topic: string; status: string; fileName?: string };
type Entry = { title: string; topic: string; content: string };
const entryKey = "xiaoxuan.admin.production.entry";
const initialEntry: Entry = { title: "", topic: "支部建设", content: "" };
const field = "mt-2 min-h-11 w-full rounded-lg border border-[#d7d0c5] bg-white px-3 py-2 text-sm outline-none focus:border-[#6f8f7e] focus:ring-2 focus:ring-[#dce7df]";

export default function ProductionPage() {
  const [items, setItems] = useState<Draft[] | null>(null);
  const [error, setError] = useState("");
  const [entry, setEntry] = useState<Entry>(initialEntry);
  const [entryReady, setEntryReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [prepared, setPrepared] = useState<Draft | null>(null);

  const loadItems = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/admin/production?view=uploads", { cache: "no-store", signal });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "读取失败");
      if (!signal?.aborted) { setItems(data.items); setError(""); }
    } catch (reason) {
      if (!signal?.aborted) setError(reason instanceof Error ? reason.message : "读取失败");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadItems(controller.signal);
    return () => controller.abort();
  }, [loadItems]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(entryKey) || "null");
      if (saved && typeof saved.title === "string" && typeof saved.topic === "string" && typeof saved.content === "string") setEntry(saved);
    } catch { /* An invalid local draft must never hide the entry form. */ }
    setEntryReady(true);
  }, []);

  useEffect(() => {
    if (!entryReady) return;
    try { localStorage.setItem(entryKey, JSON.stringify(entry)); } catch { /* Storage limits do not block production. */ }
  }, [entry, entryReady]);

  async function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true); setMessage(""); setPrepared(null);
    try {
      const response = await fetch("/api/admin/production", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "prepare", ...entry })
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "生成失败，请重试");
      const item: Draft = result.item;
      setItems((current) => [item, ...(current || []).filter((row) => row.id !== item.id)]);
      setPrepared(item);
      setMessage("已生成 Word 待审件，请核对后再上传，当前尚未公开。");
      setEntry((current) => ({ ...current, title: "", content: "" }));
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "生成失败，请重试");
    } finally { setSubmitting(false); }
  }

  return <main className="min-h-screen bg-[#f7f4ed] px-4 py-8 text-[#2f3732] sm:px-6 sm:py-10">
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/admin" className="text-sm text-[#6f8f7e]">返回后台</Link>
        <Link href="/admin/production/resources" className="text-sm text-[#6f8f7e]">历史候选资源</Link>
      </div>
      <h1 className="mt-4 text-3xl font-semibold">资料生产中心</h1>

      <section aria-labelledby="production-entry-title" className="mt-6 rounded-2xl border border-[#d9e2db] bg-white p-5 shadow-sm sm:p-6">
        <h2 id="production-entry-title" className="text-xl font-semibold">录入资料，生成待审件</h2>
        <p className="mt-2 text-sm leading-6 text-[#6d746f]">填写正文后生成私有 Word 待审件。保存后还需在下方核对，不会直接公开。</p>
        <form className="mt-5" onSubmit={prepare}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label htmlFor="production-title" className="text-sm font-medium">资料标题
              <input id="production-title" name="title" required minLength={2} maxLength={180} value={entry.title} onChange={(event) => setEntry((current) => ({ ...current, title: event.target.value }))} className={field} placeholder="例如：党支部换届选举工作流程" />
            </label>
            <label htmlFor="production-topic" className="text-sm font-medium">所属专题
              <input id="production-topic" name="topic" required maxLength={50} value={entry.topic} onChange={(event) => setEntry((current) => ({ ...current, topic: event.target.value }))} className={field} />
            </label>
          </div>
          <label htmlFor="production-content" className="mt-4 block text-sm font-medium">资料正文</label>
          <textarea id="production-content" name="content" required maxLength={100000} rows={14} value={entry.content} onChange={(event) => setEntry((current) => ({ ...current, content: event.target.value }))} className={field + " resize-y leading-7"} placeholder="在这里粘贴或填写资料正文……" />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[#7b817d]">{entry.content.length} / 100000 字 · 未提交内容保存在当前浏览器</span>
            <button type="submit" disabled={submitting || !entry.title.trim() || !entry.topic.trim() || !entry.content.trim()} className="min-h-11 rounded-full bg-[#6f8f7e] px-6 py-2.5 text-sm font-medium text-white transition hover:bg-[#5d7c6c] disabled:cursor-not-allowed disabled:opacity-45">{submitting ? "正在生成…" : "生成待审资料"}</button>
          </div>
        </form>
        {message ? <p role={prepared ? "status" : "alert"} className={"mt-4 rounded-lg p-3 text-sm " + (prepared ? "bg-[#edf3ef] text-[#486455]" : "bg-[#fff2f0] text-[#a6404d]")}>{message}</p> : null}
        {prepared ? <Link href={"/admin/new?draft=" + encodeURIComponent(prepared.id)} className="mt-3 inline-flex min-h-11 items-center rounded-full border border-[#bfc9c2] px-5 py-2 text-sm font-medium text-[#465c50]">核对“{prepared.title}”</Link> : null}
      </section>

      <section className="mt-6 rounded-2xl border border-[#e4ded2] bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">待上传资料</h2>
          <button type="button" onClick={() => void loadItems()} className="min-h-10 rounded-full border border-[#d7d0c5] px-4 text-sm text-[#59635d]">刷新</button>
        </div>
        {error ? <p role="alert" className="mt-4 text-sm text-[#a6404d]">{error}。上方录入功能仍可使用。</p> : !items ? <p className="mt-4 text-sm">正在读取资料…</p>
          : !items.length ? <p className="mt-4 text-sm text-[#6d746f]">暂无待上传资料。</p> : (
            <ul className="mt-2 divide-y divide-[#e4ded2]">
              {items.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div className="min-w-0">
                  <h3 className="break-words font-medium">{item.title}</h3>
                  <p className="mt-1 text-sm text-[#6d746f]">{item.topic}{item.status === "publishing" ? " · 上传待确认" : ""}</p>
                </div>
                <Link href={"/admin/new?draft=" + encodeURIComponent(item.id)} className="rounded-full bg-[#edf3ef] px-4 py-2 text-sm font-medium text-[#465c50]">核对资料</Link>
              </li>)}
            </ul>
          )}
      </section>
    </div>
  </main>;
}

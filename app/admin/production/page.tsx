"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import ConfirmDialog from "@/components/admin/ConfirmDialog";

type Draft = { id: string; title: string; topic: string; status: string; revision: number; fileName?: string };
const entryKey = "xiaoxuan.admin.production.entry";
const field = "mt-3 min-h-11 w-full rounded-lg border border-[#d7d0c5] bg-white px-4 py-3 text-sm outline-none focus:border-[#6f8f7e] focus:ring-2 focus:ring-[#dce7df]";

export default function ProductionPage() {
  const [items, setItems] = useState<Draft[] | null>(null);
  const [error, setError] = useState("");
  const [content, setContent] = useState("");
  const [entryReady, setEntryReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [prepared, setPrepared] = useState<Draft | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [listMessage, setListMessage] = useState<{ ok: boolean; text: string } | null>(null);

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
      if (typeof saved === "string") setContent(saved);
      // Preserve drafts created by the short-lived split-field version.
      else if (saved && typeof saved.content === "string") setContent((saved.title ? saved.title + "\n\n" : "") + saved.content);
    } catch { /* An invalid local draft must never hide the entry form. */ }
    setEntryReady(true);
  }, []);

  useEffect(() => {
    if (!entryReady) return;
    try { localStorage.setItem(entryKey, JSON.stringify(content)); } catch { /* Storage limits do not block production. */ }
  }, [content, entryReady]);

  const lines = content.split(/\r?\n/);
  const firstLine = lines.findIndex((line) => line.trim());
  const complete = firstLine >= 0 && lines.slice(firstLine + 1).join("\n").trim().length > 0;

  async function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || !complete) return;
    setSubmitting(true); setMessage(""); setPrepared(null);
    try {
      const response = await fetch("/api/admin/production", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "prepare", content })
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "生成失败，请重试");
      const item: Draft = result.item;
      setItems((current) => [item, ...(current || []).filter((row) => row.id !== item.id)]);
      setPrepared(item);
      setMessage("已生成 Word 待审件，请核对后再上传，当前尚未公开。");
      setContent("");
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "生成失败，请重试");
    } finally { setSubmitting(false); }
  }

  async function confirmDelete() {
    if (!pendingDelete || deleting) return;
    setDeleting(true); setListMessage(null);
    try {
      const response = await fetch("/api/admin/production", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_prepared", id: pendingDelete.id, revision: pendingDelete.revision })
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "删除失败，请重试");
      const id = pendingDelete.id;
      setItems((current) => current?.filter((item) => item.id !== id) || []);
      setPrepared((current) => current?.id === id ? null : current);
      setListMessage({ ok: result.item.fileRemoved !== false, text: result.item.fileRemoved === false ? "待审资料已移除，但附件清理失败。" : "已删除待审资料。" });
      setPendingDelete(null);
    } catch (reason) {
      setListMessage({ ok: false, text: reason instanceof Error ? reason.message : "删除失败，请重试" });
      setPendingDelete(null);
    } finally { setDeleting(false); }
  }

  return <main className="min-h-screen bg-[#f7f4ed] px-4 py-8 text-[#2f3732] sm:px-6 sm:py-10">
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/admin" className="text-sm text-[#6f8f7e]">返回后台</Link>
        <Link href="/admin/production/resources" className="text-sm text-[#6f8f7e]">历史候选资源</Link>
      </div>
      <h1 className="mt-4 text-3xl font-semibold">资料生产中心</h1>

      <section aria-label="资料录入" className="mt-6 rounded-2xl border border-[#d9e2db] bg-white p-5 shadow-sm sm:p-6">
        <form onSubmit={prepare}>
          <label htmlFor="production-content" className="sr-only">资料完整内容</label>
          <textarea id="production-content" name="content" required maxLength={100000} rows={18} value={content} onChange={(event) => setContent(event.target.value)} className={field + " resize-y text-base leading-8"} placeholder={"在这里粘贴或填写完整资料……\n\n第一行：资料标题\n空一行\n从下一行开始：资料正文"} />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[#7b817d]">{content.length} / 100000 字 · 未提交内容保存在当前浏览器</span>
            <button type="submit" disabled={submitting || !complete} className="min-h-11 rounded-full bg-[#6f8f7e] px-6 py-2.5 text-sm font-medium text-white transition hover:bg-[#5d7c6c] disabled:cursor-not-allowed disabled:opacity-45">{submitting ? "正在生成…" : "生成待审资料"}</button>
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
        {error ? <p role="alert" className="mt-4 text-sm text-[#a6404d]">{error}。上方录入功能仍可使用。</p> : null}
        {!items ? (!error ? <p className="mt-4 text-sm">正在读取资料…</p> : null)
          : !items.length ? <p className="mt-4 text-sm text-[#6d746f]">暂无待上传资料。</p> : (
            <ul className="mt-2 divide-y divide-[#e4ded2]">
              {items.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div className="min-w-0">
                  <h3 className="break-words font-medium">{item.title}</h3>
                  <p className="mt-1 text-sm text-[#6d746f]">{item.topic}{item.status === "publishing" ? " · 上传待确认" : ""}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Link href={"/admin/new?draft=" + encodeURIComponent(item.id)} className="rounded-full bg-[#edf3ef] px-4 py-2 text-sm font-medium text-[#465c50]">核对资料</Link>
                  <button type="button" aria-label={"删除" + item.title} title="删除待审资料" disabled={deleting || item.status !== "pending"} onClick={() => setPendingDelete(item)} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-[#a6404d] transition hover:bg-[#fff2f0] disabled:cursor-not-allowed disabled:opacity-40">
                    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5" /></svg>
                  </button>
                </div>
              </li>)}
            </ul>
          )}
        {listMessage ? <p role={listMessage.ok ? "status" : "alert"} className={"mt-3 text-sm " + (listMessage.ok ? "text-[#486455]" : "text-[#a6404d]")}>{listMessage.text}</p> : null}
      </section>
      <ConfirmDialog open={Boolean(pendingDelete)} title={"确定删除“" + (pendingDelete?.title || "") + "”吗？"} description="删除后将从待上传列表移除，附件也会清理；已经公开的资料不受影响。" busy={deleting} onConfirm={() => void confirmDelete()} onCancel={() => setPendingDelete(null)} />
    </div>
  </main>;
}

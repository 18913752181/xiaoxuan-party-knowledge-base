"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Section } from "@/components/admin/MaterialEditSection";
import type { Candidate } from "@/lib/production/types";

type EditorData = {
  item: Candidate;
  topics: string[];
  categories: string[][];
  references: Array<{ id: string; title: string; url: string }>;
};
type Send = (body: Record<string, unknown>) => Promise<void>;
const field = "mt-2 min-h-11 w-full rounded-xl border border-[#ddd5c8] bg-[#fffdf8] px-4 py-3 text-sm outline-none focus:border-[#7f9a8a]";
const button = "min-h-11 rounded-xl border border-[#ddd5c8] bg-white px-4 py-2 text-sm disabled:opacity-40";
const primaryButton = "mt-4 rounded-full bg-[#6f8f7e] px-6 py-3 text-sm font-medium text-white disabled:opacity-60";

export default function ProductionEditorPage({ params }: { params: { id: string } }) {
  const [data, setData] = useState<EditorData | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/admin/production?id=" + encodeURIComponent(params.id), { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw Error(result.error || "读取失败");
        if (!controller.signal.aborted) setData(result);
      })
      .catch((error) => { if (!controller.signal.aborted) setMessage(error.message); });
    return () => controller.abort();
  }, [params.id, version]);

  const reload = () => setVersion((current) => current + 1);
  const send: Send = async (body) => {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/production", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "操作失败");
      const error = result.results?.find((item: { ok: boolean }) => !item.ok);
      if (error) throw Error(error.error || "操作失败");
      setMessage("已保存");
      reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "操作失败");
    } finally { setBusy(false); }
  };
  return <main className="min-h-screen bg-[#f5f1ea] px-4 py-8 text-[#303731] sm:px-6">
    <div className="mx-auto max-w-5xl">
      <Link href="/admin/production" className="text-sm text-[#6f8f7e]">返回资料生产中心</Link>
      <h1 className="mt-4 text-3xl font-semibold">编辑与审核</h1>
      {data ? <p className="mt-2 text-sm text-[#6d746f]">{data.item.title}</p> : null}
      {message ? <p role="status" className="mt-4 rounded-xl bg-white p-4 text-sm">{message}</p> : null}
      {data ? <CandidateEditor key={data.item.id + ":" + data.item.revision} item={data.item} data={data} send={send} busy={busy} uploadDone={reload} report={setMessage} /> : !message ? <p className="mt-6 text-sm">正在读取资料…</p> : null}
    </div>
  </main>;
}

function CandidateEditor({ item, data, send, busy, uploadDone, report }: { item: Candidate; data: EditorData; send: Send; busy: boolean; uploadDone: () => void; report: (text: string) => void }) {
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
      const next = await response.json(); if (!response.ok) throw Error(next.error || "上传失败");
      uploadDone();
      report("附件已上传。");
      window.requestAnimationFrame(() => window.scrollTo({ top: 0 }));
    } catch (error) { report(error instanceof Error ? error.message : "上传失败"); }
    finally { setUploading(false); }
  }
  return <>
    <summary className="cursor-pointer text-sm font-medium">编辑与审核</summary>
    <p className="mt-3 text-xs text-neutral-500">原站发布时间：{item.published_date || "未明确"} · 制度核验时间：{item.policy_checked_at || "尚未核验"} · 版本 {item.revision}</p>
    <pre className="mt-2 whitespace-pre-wrap text-xs">评分 {JSON.stringify(item.scores)}</pre>
    <form onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      void send({ action: "edit", items: entry, changes: Object.fromEntries(form) });
    }}>
      <Section title="基础信息"><div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm sm:col-span-2">标题<input name="title" defaultValue={item.title} required maxLength={180} disabled={frozen} className={field} /></label>
      <label className="text-sm">发布机构<input name="publisher" defaultValue={item.publisher} maxLength={120} disabled={frozen} className={field} /></label>
      <label className="text-sm">原站发布时间<input name="published_date" defaultValue={item.published_date} maxLength={50} disabled={frozen} className={field} /></label>
      <label className="text-sm">任务分类<select name="category" defaultValue={item.category} disabled={frozen} className={field}>{data.categories.map((row) => <option key={row[0]}>{row[0]}</option>)}</select></label>
      <label className="text-sm">入库专题<select name="topic" defaultValue={item.topic} disabled={frozen} className={field}>{data.topics.map((topic) => <option key={topic}>{topic}</option>)}</select></label>
      <label className="text-sm">用途<select name="line" defaultValue={item.line} disabled={frozen} className={field}><option value="knowledge">制度依据（仅引用）</option><option value="material">党建实务资料</option></select></label>
      <label className="text-sm">使用权限<select name="rights" defaultValue={item.rights} disabled={frozen} className={field}><option value="unknown">待确认</option><option value="index_only">仅索引和链接</option><option value="original">宣知原创</option><option value="commercial_licensed">有商业授权</option></select></label>
      <label className="text-sm sm:col-span-2">审核后的简介<textarea name="summary" defaultValue={item.summary} disabled={frozen} maxLength={600} rows={3} className={field} /></label>
      </div></Section>
      <Section title="知识说明与审核依据"><div className="grid gap-3 sm:grid-cols-2">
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
      </div></Section>
      {!frozen ? <div><button className={primaryButton} disabled={busy || uploading}>保存修改</button></div> : null}
    </form>
    <Section title="资料文件">
    {item.staged_file ? <a href={"/api/admin/production/" + item.id + "/file"} className="mt-3 inline-block text-sm underline">下载待审核附件：{item.staged_file.name}</a> : null}
    {!frozen ? <form className="mt-4 flex flex-wrap items-center gap-3" onSubmit={upload}>
      <label className="text-sm">替换附件<input type="file" name="file" required accept=".doc,.docx,.xls,.xlsx,.pdf,.ppt,.pptx" className="mt-2 block max-w-full text-sm" /></label>
      <button className={button} disabled={uploading || busy}>{uploading ? "上传中…" : "保存附件"}</button>
    </form> : null}
    </Section>
    <Section title="审核与发布">
    {!frozen ? <div className="grid gap-2 text-sm">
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
    </Section>
  </>;
}

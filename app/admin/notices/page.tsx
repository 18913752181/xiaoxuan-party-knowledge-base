"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Notice } from "@/lib/home-notices";

export default function NoticesPage() {
  const [items, setItems] = useState<Notice[]>();
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/home-notices", { cache: "no-store", signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then(setItems)
      .catch(() => { if (!controller.signal.aborted) setMessage("读取失败，请刷新页面"); });
    return () => controller.abort();
  }, []);

  async function save() {
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/home-notices", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(items)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "保存失败");
      setItems(data);
      setMessage("已保存，首页将在 30 秒内同步");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存失败，请重试");
    } finally {
      setSaving(false);
    }
  }

  const input = "mt-1 w-full rounded-xl border border-brand-line px-3 py-2 text-sm";
  return (
    <section className="mx-auto max-w-2xl px-5 py-10">
      <Link href="/admin" className="text-sm text-neutral-600">返回后台</Link>
      <h1 className="mt-4 text-2xl font-semibold">首页公告</h1>
      <p className="mt-2 text-sm text-neutral-600">按列表顺序每 5 秒轮播一条。全部删除并保存后，首页隐藏公告栏。</p>
      {items && <form className="mt-5 space-y-4" onSubmit={event => { event.preventDefault(); void save(); }}>
        <fieldset disabled={saving} className="space-y-4">
          {items.map((item, index) => (
            <div key={index} className="space-y-3 rounded-2xl border border-brand-line p-4">
              <label className="block text-sm">公告文字
                <input className={input} required maxLength={60} value={item.title}
                  onChange={event => setItems(items.map((row, i) => i === index ? { ...row, title: event.target.value } : row))} />
              </label>
              <label className="block text-sm">站内链接（选填）
                <input className={input} placeholder="/library/materials" maxLength={500} value={item.href}
                  onChange={event => setItems(items.map((row, i) => i === index ? { ...row, href: event.target.value } : row))} />
              </label>
              <button type="button" className="text-sm text-brand-red" onClick={() => setItems(items.filter((_, i) => i !== index))}>删除这条</button>
            </div>
          ))}
          <div className="flex items-center justify-between gap-3">
            <button type="button" disabled={items.length >= 10} className="rounded-xl border border-brand-line px-4 py-3 text-sm disabled:opacity-50"
              onClick={() => setItems([...items, { title: "", href: "" }])}>添加公告</button>
            <button type="submit" className="rounded-xl bg-[#263c36] px-5 py-3 text-sm text-white">{saving ? "保存中…" : "保存并同步"}</button>
          </div>
        </fieldset>
      </form>}
      <p role="status" className="mt-4 text-sm text-neutral-600">{message || (!items ? "正在读取公告…" : "")}</p>
    </section>
  );
}

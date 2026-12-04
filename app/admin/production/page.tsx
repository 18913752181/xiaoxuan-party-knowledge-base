"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Draft = { id: string; title: string; topic: string; status: string; fileName?: string };

export default function ProductionPage() {
  const [items, setItems] = useState<Draft[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/admin/production?view=uploads", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw Error(data.error || "读取失败");
        if (!controller.signal.aborted) setItems(data.items);
      })
      .catch((reason) => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, []);

  return <main className="min-h-screen bg-[#f7f4ed] px-6 py-10 text-[#2f3732]">
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/admin" className="text-sm text-[#6f8f7e]">返回后台</Link>
        <Link href="/admin/production/resources" className="text-sm text-[#6f8f7e]">历史候选资源</Link>
      </div>
      <h1 className="mt-4 text-3xl font-semibold">资料生产中心</h1>
      <section className="mt-6 rounded-2xl border border-[#e4ded2] bg-white p-6 shadow-sm">
        <h2 className="text-xl font-semibold">待上传资料</h2>
        {error ? <p role="alert" className="mt-4 text-sm text-[#a6404d]">{error}</p> : !items ? <p className="mt-4 text-sm">正在读取资料…</p>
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

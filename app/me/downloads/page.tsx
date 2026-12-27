"use client";

import LoadingCat from "@/components/LoadingCat";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { listRecordedDownloads, listServerDownloads, type RecordedDownload } from "@/lib/download-file";

export default function DownloadsPage() {
  const { profile, loading } = useAuth();
  const userId = profile?.id;
  const [result, setResult] = useState<{ userId: string; records: RecordedDownload[]; failed: boolean } | null>(null);

  useEffect(() => {
    if (loading || !userId) return;
    const controller = new AbortController();
    const local = listRecordedDownloads(userId);
    listServerDownloads(controller.signal).then((server) => {
      if (controller.signal.aborted) return;
      const seen = new Set(server.map(item => item.article_slug));
      const records = [...server, ...local.filter(item => !seen.has(item.article_slug))];
      records.sort((a, b) => b.downloaded_at.localeCompare(a.downloaded_at));
      setResult({ userId, records, failed: false });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ userId, records: local, failed: true });
    });
    return () => controller.abort();
  }, [loading, userId]);

  if (loading || (userId && result?.userId !== userId)) {
    return (
      <section className="flex min-h-[55vh] items-center justify-center">
        <LoadingCat message="正在读取下载记录…" />
      </section>
    );
  }

  if (!userId || !result) {
    return <div className="py-12 text-center"><Link href="/login?redirect=/me/downloads">登录后查看下载记录</Link></div>;
  }

  const { records, failed } = result;
  return (
    <section className="mx-auto max-w-5xl px-5 py-12 lg:px-8">
      <div className="flex items-center gap-2.5">
        <span className="h-6 w-1.5 rounded-full bg-[#9a4650]" aria-hidden="true" />
        <h1 className="text-3xl font-semibold text-brand-ink">下载记录</h1>
      </div>
      <div className="mt-6 overflow-hidden rounded-2xl border border-brand-line bg-white shadow-soft">
        {records.map((record) => (
          <div key={record.article_slug} className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-line px-5 py-4 text-sm">
            <div className="min-w-0">
              <Link href={`/materials/${encodeURIComponent(record.article_slug)}`} className="break-words font-medium text-brand-ink hover:underline">
                {record.title}
              </Link>
              <p className="mt-1 text-neutral-500">
                {[record.file_type, new Date(record.downloaded_at).toLocaleString("zh-CN")].filter(Boolean).join(" · ")}
              </p>
            </div>
            <Link href={`/membership/materials?slug=${encodeURIComponent(record.article_slug.replace(/^content-/, ""))}`} className="inline-flex min-h-11 items-center rounded-xl border border-brand-line px-4 font-medium text-brand-ink hover:bg-neutral-50">
              再次下载
            </Link>
          </div>
        ))}
        {failed ? (
          <p role="alert" className="p-5 text-sm text-neutral-600">
            下载记录暂时无法完整读取。<button className="underline" onClick={() => window.location.reload()}>重新加载</button>
          </p>
        ) : null}
        {!failed && records.length === 0 ? <p className="p-8 text-neutral-500">还没有下载记录。</p> : null}
      </div>
    </section>
  );
}

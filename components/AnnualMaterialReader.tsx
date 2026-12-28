"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type AnnualMaterialReaderProps = {
  slug: string;
  title: string;
  fileName: string;
};

export default function AnnualMaterialReader({ slug, title, fileName }: AnnualMaterialReaderProps) {
  const previewPath = `/api/content-units/${encodeURIComponent(slug)}/document-preview`;
  const pagesPath = `/api/content-units/${encodeURIComponent(slug)}/document-pages`;
  const downloadPath = `/api/content-units/${encodeURIComponent(slug)}/download?attachment=1`;
  const [isMobile, setIsMobile] = useState<boolean | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 1023px)");
    const update = () => setIsMobile(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!isMobile) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    fetch(pagesPath, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json().catch(() => null) as { pages?: number; error?: string } | null;
        const pages = data?.pages;
        if (!response.ok || typeof pages !== "number" || !Number.isInteger(pages) || pages < 1) {
          throw new Error(data?.error || "全文预览加载失败，请稍后重试。");
        }
        setPageCount(pages);
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === "AbortError") return;
        setError(reason instanceof Error ? reason.message : "全文预览加载失败，请稍后重试。");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [isMobile, pagesPath, attempt]);

  return (
    <div className="fixed inset-0 z-[100] flex h-[100dvh] min-h-[480px] flex-col overflow-hidden bg-[#e8eaed] text-white lg:min-h-[560px]">
      <header className="relative z-10 flex h-14 shrink-0 items-center gap-2 bg-[#323639] px-2 shadow-md sm:h-16 sm:gap-3 sm:px-5">
        <Link
          href="/library"
          aria-label="返回资料库"
          className="flex h-10 shrink-0 items-center gap-2 rounded px-2 text-sm text-[#f1f3f4] transition hover:bg-white/10"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
          <span className="hidden sm:inline">返回资料库</span>
        </Link>
        <span aria-hidden="true" className="h-6 w-px bg-white/20" />
        <div className="min-w-0 flex-1 px-1">
          <h1 className="truncate text-sm font-medium text-[#f1f3f4] sm:text-base">{title}</h1>
          <p className="mt-0.5 hidden truncate text-xs text-[#bdc1c6] sm:block">{fileName}</p>
        </div>
        <a
          href={downloadPath}
          download={fileName}
          aria-label={`下载${title}原始文件`}
          title="下载原始文件"
          className="group flex h-11 shrink-0 items-center gap-1.5 rounded-md px-2 text-[#f1f3f4] transition hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-white/70 sm:gap-2 sm:px-4"
        >
          <span className="text-xs font-semibold sm:text-sm">下载</span>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6 transition-transform group-hover:translate-y-0.5 sm:h-7 sm:w-7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3v13M6 10l6 6 6-6M4 21h16" />
          </svg>
        </a>
      </header>

      <section aria-label={`${title}全文预览`} className="min-h-0 flex-1 p-0 lg:p-4">
        {isMobile === null ? <PreviewMessage>正在适配预览…</PreviewMessage> : isMobile ? (
          <div className="h-full overflow-y-auto overscroll-contain bg-[#525659] px-2 py-3 sm:px-4" aria-busy={loading}>
            <div className="mx-auto w-full max-w-3xl">
              {pageCount ? <p className="sticky top-1 z-10 mx-auto mb-3 w-fit rounded-full bg-[#323639]/90 px-3 py-1.5 text-center text-xs text-white shadow-md backdrop-blur">共 {pageCount} 页 · 上下滑动查看全部</p> : null}
              {loading ? <PreviewMessage>正在准备全文预览…</PreviewMessage> : null}
              {error ? <div className="rounded-lg bg-white p-6 text-center text-sm text-neutral-700">
                <p>{error}</p>
                <button type="button" className="mt-4 min-h-11 rounded-lg bg-[#323639] px-5 text-white" onClick={() => setAttempt((value) => value + 1)}>重新加载</button>
              </div> : null}
              {pageCount !== null ? <div className="grid gap-3 pb-4">
                {Array.from({ length: pageCount }, (_, index) => (
                  <MobileDocumentPage key={index + 1} page={index + 1} path={pagesPath} title={title} />
                ))}
              </div> : null}
            </div>
          </div>
        ) : (
          <iframe
            title={`${title}全文 PDF 预览`}
            src={`${previewPath}#toolbar=1&navpanes=0&view=FitH`}
            className="h-full w-full border-0 bg-[#525659] sm:rounded-sm sm:shadow-lg"
          >
            <p className="p-8 text-neutral-800">
              当前浏览器无法直接预览 PDF。请<a href={downloadPath} download={fileName} className="font-semibold underline">下载{title}</a>后查看。
            </p>
          </iframe>
        )}
      </section>

      <footer className="flex h-9 shrink-0 items-center justify-center bg-[#f1f3f4] px-4 text-center text-xs text-[#5f6368]">
        <span>年度会员专属 · 全文预览</span>
        <span aria-hidden="true" className="mx-3 hidden sm:inline">·</span>
        <a href={downloadPath} download={fileName} className="hidden font-medium text-[#7f353e] underline underline-offset-2 sm:inline">下载原始文件</a>
      </footer>
    </div>
  );
}

function PreviewMessage({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full min-h-40 items-center justify-center p-8 text-center text-sm text-[#f1f3f4]">{children}</div>;
}

function MobileDocumentPage({ page, path, title }: { page: number; path: string; title: string }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  return (
    <div className={`relative overflow-hidden rounded-sm bg-white shadow-lg ${loaded ? "" : "aspect-[1/1.414]"}`}>
      {!loaded && !failed ? <div className="absolute inset-0 flex items-center justify-center text-sm text-neutral-400">第 {page} 页加载中…</div> : null}
      {failed ? <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-neutral-600">
        <p>第 {page} 页加载失败</p>
        <button type="button" className="min-h-11 rounded-lg bg-[#323639] px-4 text-white" onClick={() => { setFailed(false); setAttempt((value) => value + 1); }}>重试本页</button>
      </div> : (
        // eslint-disable-next-line @next/next/no-img-element -- Protected, server-rendered PDF page image.
        <img
          key={attempt}
          src={`${path}?page=${page}&retry=${attempt}`}
          alt={`${title}第 ${page} 页`}
          loading={page <= 2 ? "eager" : "lazy"}
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={loaded ? "block h-auto w-full" : "absolute inset-0 h-full w-full opacity-0"}
        />
      )}
    </div>
  );
}

import Link from "next/link";

type AnnualMaterialReaderProps = {
  slug: string;
  title: string;
  fileName: string;
};

export default function AnnualMaterialReader({ slug, title, fileName }: AnnualMaterialReaderProps) {
  const previewPath = `/api/content-units/${encodeURIComponent(slug)}/document-preview`;
  const downloadPath = `/api/content-units/${encodeURIComponent(slug)}/download?attachment=1`;

  return (
    <div className="fixed inset-0 z-[100] flex h-[100dvh] min-h-[560px] flex-col overflow-hidden bg-[#e8eaed] text-white">
      <header className="relative z-10 flex h-16 shrink-0 items-center gap-3 bg-[#323639] px-3 shadow-md sm:px-5">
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
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] font-medium text-[#f1f3f4] sm:text-base">{title}</h1>
          <p className="mt-0.5 hidden truncate text-xs text-[#bdc1c6] sm:block">{fileName}</p>
        </div>
        <a
          href={downloadPath}
          download={fileName}
          aria-label={`下载${title}原始文件`}
          title="下载原始文件"
          className="group flex h-11 shrink-0 items-center gap-2 rounded-md px-3 text-[#f1f3f4] transition hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-white/70 sm:px-4"
        >
          <span className="hidden text-sm font-semibold sm:inline">下载</span>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-7 w-7 transition-transform group-hover:translate-y-0.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3v13M6 10l6 6 6-6M4 21h16" />
          </svg>
        </a>
      </header>

      <section aria-label={`${title}全文预览`} className="min-h-0 flex-1 p-0 sm:p-4">
        <iframe
          title={`${title}全文 PDF 预览`}
          src={`${previewPath}#toolbar=1&navpanes=0&view=FitH`}
          className="h-full w-full border-0 bg-[#525659] sm:rounded-sm sm:shadow-lg"
        >
          <p className="p-8 text-neutral-800">
            当前浏览器无法直接预览 PDF。请<a href={downloadPath} download={fileName} className="font-semibold underline">下载{title}</a>后查看。
          </p>
        </iframe>
      </section>

      <footer className="flex h-9 shrink-0 items-center justify-center bg-[#f1f3f4] px-4 text-center text-xs text-[#5f6368]">
        <span>年度会员专属 · 全文预览</span>
        <span aria-hidden="true" className="mx-3 hidden sm:inline">·</span>
        <a href={downloadPath} download={fileName} className="hidden font-medium text-[#7f353e] underline underline-offset-2 sm:inline">下载原始文件</a>
      </footer>
    </div>
  );
}

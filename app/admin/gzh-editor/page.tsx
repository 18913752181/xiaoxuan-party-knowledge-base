"use client";

import Link from "next/link";
import { CoverGenerator } from "./CoverGenerator";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatGzhArticle, GZH_LAYOUTS, getGzhColors, type GzhLayout, type GzhTheme } from "@/lib/gzh-formatter";

const draftKey = "xiaoxuan.admin.gzh-editor.draft";
const themeKey = "xiaoxuan.admin.gzh-editor.theme";
const layoutKey = "xiaoxuan.admin.gzh-editor.layout";
const sample = "把事情做得更清楚\n01 思考与行动\n好的工作始于准确理解问题。\n\n其核心是把目标落实到具体行动。\n\n02 有序推进\n明确步骤，持续跟进。";

function LayoutPicker({ value, onChange, theme }: { value: GzhLayout; onChange: (layout: GzhLayout) => void; theme: GzhTheme }) {
  return (
    <div className="grid grid-cols-2 gap-3" role="group" aria-label="排版风格">
      {GZH_LAYOUTS.map((layout) => {
        const selected = value === layout.id;
        const miniature = formatGzhArticle(sample, "", selected ? theme : layout.defaultTheme, layout.id);
        return (
          <button key={layout.id} type="button" aria-pressed={selected} onClick={() => onChange(layout.id)} className={`min-w-0 rounded-xl border p-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#059669] ${selected ? "border-[#059669] bg-[#f0faf5]" : "border-[#d1d5db] bg-white hover:border-[#9ca3af]"}`}>
            <span className={`mb-2 block text-sm font-semibold ${selected ? "text-[#047857]" : "text-[#262626]"}`}>{layout.name}</span>
            <div className="mx-auto h-[132px] w-full max-w-[145px] overflow-hidden rounded-md border border-[#e5e7eb] bg-white px-1.5 pt-1.5" aria-hidden="true">
              <div className="w-[310px] origin-top-left scale-[0.36]">
                <p className="mb-4 text-[18px] font-bold text-[#202020]">{miniature.title}</p>
                <div dangerouslySetInnerHTML={{ __html: miniature.body }} />
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}

function ThemePicker({ layout, value, onChange }: { layout: GzhLayout; value: GzhTheme; onChange: (theme: GzhTheme) => void }) {
  return (
    <div className="grid grid-cols-3 gap-2" role="group" aria-label="排版颜色">
      {getGzhColors(layout).map((theme) => (
        <button key={theme.id} type="button" aria-pressed={value === theme.id} onClick={() => onChange(theme.id)} className={`flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-lg border px-1.5 text-xs transition-colors sm:text-sm ${value === theme.id ? "border-[#059669] bg-[#ecfdf5] font-semibold text-[#047857]" : "border-[#d1d5db] bg-white text-[#4b5563] hover:border-[#9ca3af]"}`}>
          <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: theme.primary }} aria-hidden="true" />
          {theme.name}
        </button>
      ))}
    </div>
  );
}
export default function GzhEditorPage() {
  const [source, setSource] = useState("");
  const [storageReady, setStorageReady] = useState(false);
  const [theme, setTheme] = useState<GzhTheme>("classic");
  const [layout, setLayout] = useState<GzhLayout>("xiaoxuan");
  const [coverOpen, setCoverOpen] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [message, setMessage] = useState("");
  const previewRef = useRef<HTMLDivElement>(null);
  const sourceRef = useRef<HTMLTextAreaElement>(null);
  const article = useMemo(() => formatGzhArticle(source, "", theme, layout), [source, theme, layout]);

  useEffect(() => {
    setSource(localStorage.getItem(draftKey) || "");
    const savedTheme = localStorage.getItem(themeKey);
    const savedLayout = localStorage.getItem(layoutKey);
    const restoredLayout = GZH_LAYOUTS.find((item) => item.id === savedLayout)?.id || "xiaoxuan";
    setLayout(restoredLayout);
    if (getGzhColors(restoredLayout).some((item) => item.id === savedTheme)) setTheme(savedTheme as GzhTheme);
    else setTheme(GZH_LAYOUTS.find((item) => item.id === restoredLayout)!.defaultTheme);
    setStorageReady(true);
  }, []);

  useEffect(() => {
    if (!storageReady) return;
    if (source) localStorage.setItem(draftKey, source);
    else localStorage.removeItem(draftKey);
  }, [source, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    localStorage.setItem(themeKey, theme);
    localStorage.setItem(layoutKey, layout);
  }, [theme, layout, storageReady]);

  function changeLayout(next: GzhLayout) {
    if (next === layout) return;
    setLayout(next);
    setTheme(GZH_LAYOUTS.find((item) => item.id === next)!.defaultTheme);
    setMessage("");
  }

  function clearSource() {
    setSource("");
    setMessage("");
    localStorage.removeItem(draftKey);
    sourceRef.current?.focus();
  }

  function openPreview() {
    if (!source.trim()) {
      setMessage("请先粘贴文章内容。");
      return;
    }
    setMessage("");
    setPreviewing(true);
    window.scrollTo(0, 0);
  }

  async function copyArticle() {
    const plain = previewRef.current?.innerText || "";
    if (navigator.clipboard && window.ClipboardItem) {
      try {
        const item = new ClipboardItem({
          "text/html": new Blob([article.html], { type: "text/html" }),
          "text/plain": new Blob([plain], { type: "text/plain" }),
        });
        await navigator.clipboard.write([item]);
        setMessage("已复制！去公众号编辑器按 Ctrl+V 粘贴即可");
        window.setTimeout(() => setMessage(""), 2800);
        return;
      } catch {}
    }
    const textarea = document.createElement("textarea");
    let handler: ((event: ClipboardEvent) => void) | null = null;
    let copied = false;
    try {
      handler = (event: ClipboardEvent) => {
        if (!event.clipboardData) return;
        event.clipboardData.setData("text/html", article.html);
        event.clipboardData.setData("text/plain", plain);
        event.preventDefault();
      };
      document.addEventListener("copy", handler, { once: true });
      textarea.value = plain;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.left = "-9999px";
      textarea.style.top = "0";
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    } finally {
      textarea.remove();
      if (handler) document.removeEventListener("copy", handler);
    }
    setMessage(copied ? "已复制！去公众号编辑器按 Ctrl+V 粘贴即可" : "浏览器阻止复制，请换 Edge 或 Chrome 后重试");
    window.setTimeout(() => setMessage(""), 2800);
  }

  if (previewing) {
    return (
      <main className="fixed inset-0 z-[70] overflow-y-auto bg-[#eef0f2] font-sans text-[#262626]">
        {coverOpen && <CoverGenerator title={article.title} onClose={() => setCoverOpen(false)} />}
        <div className="fixed inset-x-0 top-0 z-[80] flex h-[54px] items-center justify-between bg-white px-4 shadow-[0_1px_10px_rgba(0,0,0,0.08)]">
          <button type="button" onClick={() => setPreviewing(false)} className="min-h-11 shrink-0 text-left text-[13px] leading-[1.4] text-[#4b5563] outline-none hover:text-[#111827] focus-visible:underline">
            <span className="sm:hidden">返回修改</span>
            <span className="hidden sm:inline">返回修改</span>
          </button>
          <button type="button" className="min-h-10 rounded-lg border border-[#b9ccc4] bg-white px-3 text-sm font-medium text-[#24594c] hover:bg-[#edf7f1]" onClick={() => setCoverOpen(true)}>生成封面</button>
          <button type="button" onClick={copyArticle} className="min-h-11 shrink-0 rounded-[9px] bg-[#059669] px-5 text-sm font-bold text-white shadow-[0_3px_10px_rgba(5,150,105,0.28)] transition-colors hover:bg-[#047857] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857] active:translate-y-px">复制到公众号</button>
        </div>
        {message ? <p role="status" className="fixed left-1/2 top-[66px] z-[90] max-w-[88vw] -translate-x-1/2 rounded-[10px] bg-[#111827] px-5 py-3 text-center text-sm font-semibold text-white shadow-lg">{message}</p> : null}
        <div className="mx-auto mb-16 mt-[78px] max-w-[700px] px-2">
          <div className="mb-3 rounded-lg bg-white p-2">
            <ThemePicker layout={layout} value={theme} onChange={setTheme} />
          </div>
          <article className="bg-white px-4 py-6 sm:px-7">
            {layout === "xuanzhi" ? <header className="mb-8"><h1 className="mb-3 break-words text-[23px] font-bold leading-[1.5] text-[#202020]">{article.title}</h1><p className="text-sm text-[#999999]">宣知</p></header> : null}
            <div ref={previewRef} dangerouslySetInnerHTML={{ __html: article.html }} />
          </article>
          <button type="button" onClick={() => setPreviewing(false)} className="mx-auto mt-8 hidden min-h-11 rounded-full border border-[#d1d5db] bg-white px-6 text-sm text-[#4b5563] hover:border-[#059669] hover:text-[#047857] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#059669] sm:block">返回修改原文</button>
        </div>
      </main>
    );
  }

  return (
    <main className="fixed inset-0 z-[70] overflow-y-auto bg-[#eef0f2] px-4 py-8 font-sans text-[#262626] sm:py-12">
        {coverOpen && <CoverGenerator title={article.title} onClose={() => setCoverOpen(false)} />}
      <div className="mx-auto max-w-[700px]">
        <div className="flex min-h-11 items-center justify-between gap-4">
          <Link href="/admin" className="py-2 text-sm text-[#4b5563] underline-offset-4 hover:text-[#111827] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#059669]">返回后台</Link>
          <button type="button" className="min-h-10 rounded-lg border border-[#b9ccc4] bg-white px-3 text-sm font-medium text-[#24594c] hover:bg-[#edf7f1]" onClick={() => setCoverOpen(true)}>生成封面</button>
        </div>
        <h1 className="mt-5 text-2xl font-bold text-[#171717]">公众号排版</h1>
        <p className="mt-2 text-sm leading-7 text-[#4b5563]">粘贴文章，选择排版风格和颜色。第一行作为文章标题。</p>
        <fieldset className="mt-6">
          <legend className="mb-2 text-sm font-medium text-[#374151]">排版风格</legend>
          <LayoutPicker value={layout} onChange={changeLayout} theme={theme} />
        </fieldset>
        <fieldset className="mt-4">
          <legend className="mb-2 text-sm font-medium text-[#374151]">颜色</legend>
          <ThemePicker layout={layout} value={theme} onChange={setTheme} />
        </fieldset>
        <div className="mt-6 flex items-center justify-between gap-3">
          <label htmlFor="article-source" className="text-sm font-medium text-[#374151]">文章原文</label>
          <button type="button" onClick={clearSource} disabled={!source} className="min-h-10 rounded-lg border border-[#d1d5db] bg-white px-4 text-sm text-[#4b5563] transition-colors hover:border-[#9ca3af] hover:bg-[#f9fafb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#059669] disabled:cursor-not-allowed disabled:opacity-40">清空内容</button>
        </div>
        <textarea ref={sourceRef} id="article-source" value={source} onChange={(event) => { setSource(event.target.value); setMessage(""); }} placeholder={"在这里粘贴文章……\n\n支持 Markdown 和纯文本。\n01｜章节标题　## 章节标题　### 小标题\n**重点**　==浅色标注==　__实线__　++虚线++"} spellCheck={false} className="mt-2 min-h-[58vh] w-full resize-y rounded-lg border border-[#d1d5db] bg-white p-5 text-base leading-8 outline-none placeholder:text-[#6b7280] focus:border-[#059669] focus:ring-2 focus:ring-[#a7f3d0]" />
        <div className="mt-3 rounded-lg border border-dashed border-[#b9d5d7] bg-[#f4f9f9] px-4 py-3 text-xs leading-6 text-[#52666a]">
          <p>“小宣”风格会用绿色虚线标注行动要求，用主题色标注核心判断、制度名称和普通段落导语；每段最多两处，只加样式、不改原文。</p>
          <p className="mt-1">“小宣日记”采用白底、深灰正文和浅绿点缀，不做自动标注，适合复盘、记录和生活化表达。</p>
          <p className="mt-1">手动指定：<code>**重点**</code>　<code>==浅色标注==</code>　<code>__实线下划线__</code>　<code>++虚线下划线++</code></p>
          <p className="mt-1">段首写“注意：”“核心结论：”“落实要点：”会生成对应提示块。</p>
        </div>
        {message ? <p role="alert" className="mt-3 text-sm text-[#a43f35]">{message}</p> : null}
        <button type="button" onClick={openPreview} disabled={!source.trim()} className="mt-5 min-h-12 w-full rounded-[9px] bg-[#059669] px-6 text-sm font-bold text-white shadow-[0_3px_10px_rgba(5,150,105,0.28)] transition-colors hover:bg-[#047857] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857] disabled:cursor-not-allowed disabled:opacity-45">生成排版</button>
        <p className="mt-4 text-center text-xs leading-6 text-[#4b5563]">内容仅保存在当前浏览器，不会上传到公众号。</p>
      </div>
    </main>
  );
}

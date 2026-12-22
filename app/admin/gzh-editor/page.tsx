"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatGzhArticle, GZH_THEMES, type GzhTheme } from "@/lib/gzh-formatter";

const draftKey = "xiaoxuan.admin.gzh-editor.draft";
const themeKey = "xiaoxuan.admin.gzh-editor.theme";

function ThemePicker({ value, onChange, compact = false }: { value: GzhTheme; onChange: (theme: GzhTheme) => void; compact?: boolean }) {
  return (
    <div className={`flex ${compact ? "items-center gap-1" : "grid grid-cols-3 gap-2"}`} role="group" aria-label="排版主题">
      {GZH_THEMES.map((theme) => {
        const selected = value === theme.id;
        return (
          <button
            key={theme.id}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(theme.id)}
            className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#059669] ${selected ? "border-[#059669] bg-[#ecfdf5] font-semibold text-[#047857]" : "border-[#d1d5db] bg-white text-[#4b5563] hover:border-[#9ca3af]"} ${compact ? "min-w-[92px]" : "w-full"}`}
          >
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: theme.primary }} aria-hidden="true" />
            {theme.name}
          </button>
        );
      })}
    </div>
  );
}

export default function GzhEditorPage() {
  const [source, setSource] = useState("");
  const [theme, setTheme] = useState<GzhTheme>("classic");
  const [previewing, setPreviewing] = useState(false);
  const [message, setMessage] = useState("");
  const previewRef = useRef<HTMLDivElement>(null);
  const article = useMemo(() => formatGzhArticle(source, "", theme), [source, theme]);

  useEffect(() => {
    setSource(localStorage.getItem(draftKey) || "");
    const savedTheme = localStorage.getItem(themeKey);
    if (GZH_THEMES.some((item) => item.id === savedTheme)) setTheme(savedTheme as GzhTheme);
  }, []);

  useEffect(() => {
    if (source) localStorage.setItem(draftKey, source);
    else localStorage.removeItem(draftKey);
  }, [source]);

  useEffect(() => {
    localStorage.setItem(themeKey, theme);
  }, [theme]);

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
        <div className="fixed inset-x-0 top-0 z-[80] flex h-[54px] items-center justify-between bg-white px-4 shadow-[0_1px_10px_rgba(0,0,0,0.08)]">
          <button type="button" onClick={() => setPreviewing(false)} className="min-h-11 shrink-0 text-left text-[13px] leading-[1.4] text-[#4b5563] outline-none hover:text-[#111827] focus-visible:underline sm:pointer-events-none">
            <span className="sm:hidden">返回修改</span>
            <span className="hidden sm:inline">👇 下方是排版效果 · 点右侧 <b className="text-[#111827]">复制</b> 直接粘到公众号</span>
          </button>
          <div className="hidden lg:block"><ThemePicker value={theme} onChange={setTheme} compact /></div>
          <button type="button" onClick={copyArticle} className="min-h-11 shrink-0 rounded-[9px] bg-[#059669] px-5 text-sm font-bold text-white shadow-[0_3px_10px_rgba(5,150,105,0.28)] transition-colors hover:bg-[#047857] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857] active:translate-y-px">复制到公众号</button>
        </div>
        {message ? <p role="status" className="fixed left-1/2 top-[66px] z-[90] max-w-[88vw] -translate-x-1/2 rounded-[10px] bg-[#111827] px-5 py-3 text-center text-sm font-semibold text-white shadow-lg">{message}</p> : null}
        <div className="mx-auto mb-16 mt-[78px] max-w-[700px] px-2">
          <div ref={previewRef} className="bg-white" dangerouslySetInnerHTML={{ __html: article.html }} />
          <button type="button" onClick={() => setPreviewing(false)} className="mx-auto mt-8 hidden min-h-11 rounded-full border border-[#d1d5db] bg-white px-6 text-sm text-[#4b5563] hover:border-[#059669] hover:text-[#047857] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#059669] sm:block">返回修改原文</button>
        </div>
      </main>
    );
  }

  return (
    <main className="fixed inset-0 z-[70] overflow-y-auto bg-[#eef0f2] px-4 py-8 font-sans text-[#262626] sm:py-12">
      <div className="mx-auto max-w-[700px]">
        <div className="flex min-h-11 items-center justify-between gap-4">
          <Link href="/admin" className="py-2 text-sm text-[#4b5563] underline-offset-4 hover:text-[#111827] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#059669]">返回后台</Link>
          <span className="text-xs text-[#4b5563]">无需 Token</span>
        </div>
        <h1 className="mt-5 text-2xl font-bold text-[#171717]">公众号排版</h1>
        <p className="mt-2 text-sm leading-7 text-[#4b5563]">粘贴文章，选择喜欢的主题。第一行作为文章标题。</p>
        <fieldset className="mt-6">
          <legend className="mb-2 text-sm font-medium text-[#374151]">排版主题</legend>
          <ThemePicker value={theme} onChange={setTheme} />
        </fieldset>
        <label htmlFor="article-source" className="sr-only">粘贴文章原文</label>
        <textarea id="article-source" value={source} onChange={(event) => { setSource(event.target.value); setMessage(""); }} placeholder={"在这里粘贴文章……\n\n支持 Markdown 和纯文本。\n## 章节标题　### 小标题　**加粗**　__下划线__"} spellCheck={false} className="mt-6 min-h-[58vh] w-full resize-y rounded-lg border border-[#d1d5db] bg-white p-5 text-base leading-8 outline-none placeholder:text-[#6b7280] focus:border-[#059669] focus:ring-2 focus:ring-[#a7f3d0]" />
        {message ? <p role="alert" className="mt-3 text-sm text-[#a43f35]">{message}</p> : null}
        <button type="button" onClick={openPreview} disabled={!source.trim()} className="mt-5 min-h-12 w-full rounded-[9px] bg-[#059669] px-6 text-sm font-bold text-white shadow-[0_3px_10px_rgba(5,150,105,0.28)] transition-colors hover:bg-[#047857] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857] disabled:cursor-not-allowed disabled:opacity-45">生成排版</button>
        <p className="mt-4 text-center text-xs leading-6 text-[#4b5563]">内容仅保存在当前浏览器，不会上传到公众号。</p>
      </div>
    </main>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatGzhArticle } from "@/lib/gzh-formatter";

const draftKey = "xiaoxuan.admin.gzh-editor.draft";
const sample = `# 年底了，党支部需要向党员公布党费收缴情况吗？

临近年底，不少党务工作者开始整理**年度党费台账**、核对党员交纳党费情况。

## 党支部必须每年公布党费收缴情况吗？

党支部应当每年向党员公布一次党费收缴情况。

## 需要公布哪些内容？

| 公布事项 | 具体内容 |
|---|---|
| 党费收缴情况 | 应收金额、实收金额 |
| 党费上缴情况 | 上缴金额、上缴情况 |

### 实际操作步骤

1. 核对党费台账及上缴记录。
2. 形成书面材料并向全体党员公布。
3. 做好通报材料和会议记录归档。

> 公开透明、账目清晰、可查可溯。`;

export default function GzhEditorPage() {
  const [source, setSource] = useState("");
  const [title, setTitle] = useState("");
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const [copying, setCopying] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  const article = useMemo(() => formatGzhArticle(source, title), [source, title]);
  const html = article.html;

  useEffect(() => {
    const saved = localStorage.getItem(draftKey) || "";
    setSource(saved);
    setTitle(saved.trim() ? formatGzhArticle(saved).title : "");
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) localStorage.setItem(draftKey, source);
  }, [ready, source]);

  function editSource(value: string) {
    setSource(value);
    setTitle(value.trim() ? formatGzhArticle(value).title : "");
    setMessage("");
  }

  async function copyArticle() {
    if (!source.trim()) { setMessage("请先粘贴文章内容。"); return; }
    setCopying(true);
    setMessage("");
    const plain = previewRef.current?.innerText || "";
    const legacyCopy = () => {
      const handler = (event: ClipboardEvent) => {
        event.clipboardData?.setData("text/html", html);
        event.clipboardData?.setData("text/plain", plain);
        event.preventDefault();
      };
      document.addEventListener("copy", handler, { once: true });
      const ok = document.execCommand("copy");
      document.removeEventListener("copy", handler);
      if (!ok) throw new Error("copy failed");
    };
    try {
      try {
        if (!navigator.clipboard || !window.ClipboardItem) throw new Error("legacy clipboard");
        const item = new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([plain], { type: "text/plain" }),
        });
        await navigator.clipboard.write([item]);
      } catch {
        legacyCopy();
      }
      setMessage("已复制排版。请前往公众号后台，在正文区域按 Ctrl+V 粘贴。");
    } catch {
      setMessage("浏览器阻止了复制，请使用 Edge 或 Chrome，并允许本网站访问剪贴板后重试。");
    } finally {
      setCopying(false);
    }
  }

  function downloadHtml() {
    if (!source.trim()) { setMessage("请先粘贴文章内容。"); return; }
    const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${title || "公众号文章"}_小宣同志排版.html`;
    anchor.click();
    URL.revokeObjectURL(url);
    setMessage("干净正文 HTML 已下载。");
  }

  const checks = [
    { label: "正文内容", pass: article.characters > 0, detail: article.characters > 0 ? `${article.characters} 字` : "等待粘贴" },
    { label: "文章结构", pass: article.paragraphs > 0, detail: `${article.headings} 个标题 · ${article.paragraphs} 个段落` },
    { label: "粘贴安全", pass: true, detail: "HTML 已转义 · 无脚本 · 无 Token" },
  ];

  return (
    <main className="min-h-screen bg-[#f7f4ed] px-4 py-8 text-[#2f3732] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1500px]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/admin" className="min-h-11 py-2 text-sm font-medium text-[#587363] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#587363]">返回后台</Link>
          <span className="text-xs text-[#68746d]">内容仅保存在当前浏览器 · 无需公众号 Token</span>
        </div>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-5">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">公众号排版</h1>
            <p className="mt-2 text-sm leading-7 text-[#68746d]">粘贴文章，自动套用“小宣同志”主题；检查无误后，直接复制到公众号后台。</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => editSource(sample)} className="min-h-11 rounded-full border border-[#d5cec1] bg-white px-4 text-sm font-medium transition hover:border-[#6f8f7e] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#587363]">填入示例</button>
            <button type="button" onClick={() => { if (!source || window.confirm("确定清空当前文章吗？已清空内容可通过重新粘贴恢复。")) editSource(""); }} className="min-h-11 rounded-full border border-[#d5cec1] bg-white px-4 text-sm font-medium transition hover:border-[#a45d50] hover:text-[#934c40] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#587363]">清空</button>
          </div>
        </div>

        <div className="mt-7 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <section aria-labelledby="editor-heading" className="rounded-2xl border border-[#e4ded2] bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-center justify-between gap-4">
              <h2 id="editor-heading" className="text-lg font-semibold">文章原文</h2>
              <span className="text-xs text-[#68746d]">支持 Markdown 与纯文本</span>
            </div>
            <label htmlFor="article-title" className="mt-5 block text-sm font-medium">文章标题</label>
            <input id="article-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="粘贴原文后自动识别，也可手动修改" className="mt-2 h-12 w-full rounded-xl border border-[#ddd5c8] bg-[#fffdf8] px-4 text-base outline-none focus:border-[#6f8f7e] focus:ring-2 focus:ring-[#dce5df]" />
            <label htmlFor="article-source" className="mt-5 block text-sm font-medium">正文内容</label>
            <textarea id="article-source" value={source} onChange={(event) => editSource(event.target.value)} placeholder={"在这里粘贴文章……\n\n第一行作为标题；## 为章节标题，### 为小标题。\n支持 **加粗**、__下划线__、表格、列表、引用和数字步骤。"} spellCheck={false} className="mt-2 min-h-[560px] w-full resize-y rounded-xl border border-[#ddd5c8] bg-[#fffdf8] p-4 font-mono text-sm leading-7 outline-none focus:border-[#6f8f7e] focus:ring-2 focus:ring-[#dce5df]" />
            <div className="mt-5 grid gap-2 sm:grid-cols-3">
              {checks.map((check) => <div key={check.label} className="rounded-xl bg-[#f5f6f2] px-3 py-3"><p className={`text-sm font-medium ${check.pass ? "text-[#456653]" : "text-[#8a5c50]"}`}><span aria-hidden="true">{check.pass ? "✓" : "○"}</span> {check.label}</p><p className="mt-1 text-xs leading-5 text-[#68746d]">{check.detail}</p></div>)}
            </div>
          </section>

          <section aria-labelledby="preview-heading" className="min-w-0">
            <div className="rounded-2xl border border-[#e4ded2] bg-white p-5 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><h2 id="preview-heading" className="text-lg font-semibold">小宣同志 · 实时预览</h2><p className="mt-1 text-xs text-[#68746d]">右侧效果即复制到公众号的正文</p></div>
                <span className="rounded-full bg-[#eef3f0] px-3 py-1 text-xs font-medium text-[#456653]">自动排版</span>
              </div>
              <div className="mx-auto mt-5 max-w-[680px] rounded-xl border border-[#eee8de] bg-white p-5 sm:p-8">
                {source.trim() ? <div ref={previewRef} dangerouslySetInnerHTML={{ __html: html }} /> : <div className="flex min-h-[480px] items-center justify-center text-center"><div><p className="text-lg font-medium text-[#56655c]">等待粘贴文章</p><p className="mt-2 text-sm leading-7 text-[#68746d]">输入正文后，这里会立即显示排版效果。<br />也可点击上方“填入示例”体验完整流程。</p></div></div>}
              </div>
            </div>
            <div className="sticky bottom-3 z-10 mt-4 rounded-2xl border border-[#ded8cc] bg-[#fffdf9] p-4 shadow-lg">
              <div className="flex flex-col gap-3 sm:flex-row">
                <button type="button" onClick={copyArticle} disabled={copying || !source.trim()} className="min-h-12 flex-1 rounded-full bg-[#587363] px-6 text-sm font-semibold text-white transition hover:bg-[#456052] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#456052] disabled:cursor-not-allowed disabled:opacity-45">{copying ? "正在复制…" : "复制到公众号"}</button>
                <button type="button" onClick={downloadHtml} disabled={!source.trim()} className="min-h-12 rounded-full border border-[#d5cec1] bg-white px-5 text-sm font-medium transition hover:border-[#6f8f7e] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#587363] disabled:cursor-not-allowed disabled:opacity-45">下载 HTML</button>
              </div>
              <p className="mt-3 text-center text-xs leading-5 text-[#68746d]">复制后前往微信公众平台粘贴；登录、封面设置和发布仍在公众号后台完成。</p>
            </div>
            {message ? <p role="status" className="mt-3 rounded-xl border border-[#dce5df] bg-[#f0f5f1] px-4 py-3 text-sm leading-6 text-[#456653]">{message}</p> : null}
          </section>
        </div>
      </div>
    </main>
  );
}

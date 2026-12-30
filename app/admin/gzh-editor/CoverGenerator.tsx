import { useEffect, useRef, useState } from "react";

import { coverImage, coverStyles, type CoverStyle, chooseScene, drawCover, scenes, type Scene } from "./cover";

export function CoverGenerator({ title, onClose }: { title: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const initial = title === "未命名文章" ? "" : title;
  const [preview, setPreview] = useState<{ url: string; blob: Blob } | null>(null);
  const [exportError, setExportError] = useState(false);
  const [text, setText] = useState(initial);
  const [subject, setSubject] = useState("");
  const [scene, setScene] = useState<Scene>(chooseScene(initial));
  const [style, setStyle] = useState<CoverStyle>("study");
  const imagePath = coverImage(scene, style);
  const [art, setArt] = useState<HTMLImageElement | null>(null);
  const [artError, setArtError] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const [status, setStatus] = useState("");

  useEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    return () => panel.close();
  }, []);

  useEffect(() => {
    const image = new Image();
    let active = true;
    setArt(null);
    setArtError(false);
    image.src = imagePath;
    image.decode().then(() => {
      if (active) setArt(image);
    }).catch(() => {
      if (active) setArtError(true);
    });
    return () => { active = false; };
  }, [imagePath]);

  useEffect(() => {
    setPreview(null);
    setExportError(false);
    if (art?.getAttribute("src") !== imagePath) return;
    const target = canvas.current!;
    let active = true;
    let url = "";
    try {
      drawCover(target, text, scene, art, subject, style);
      target.toBlob(blob => {
        if (!active) return;
        if (!blob) return setExportError(true);
        url = URL.createObjectURL(blob);
        setPreview({ url, blob });
      }, "image/png");
    } catch {
      setExportError(true);
    }
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [text, scene, art, imagePath, subject, style]);

  async function generate(action: "title" | "cover") {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setStatus(action === "title" ? "正在优化标题…" : "正在匹配配图…");
    try {
      const response = await fetch("/api/admin/gzh-cover", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: text.trim(), action, previous: scene }), signal: controller.signal
      });
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (result.mode !== "deepseek") throw new Error();
      if (action === "title") {
        setText(result.title);
        setStatus("标题已优化，可手动修改");
      } else {
        setScene(result.scene);
        setSubject(result.subject);
        setStatus("已按标题匹配配图");
      }
    } catch {
      if (!controller.signal.aborted) {
        if (action === "cover") {
          setScene(chooseScene(text));
          setSubject("");
          setStatus("已按本地规则匹配配图");
        } else setStatus("AI 暂不可用，已保留原题");
      }
    }
  }

  useEffect(() => {
    return () => pending.current?.abort();
  }, []);

  function stopSuggestion() {
    pending.current?.abort();
    setStatus("");
  }

  const filename = "小宣同志-" + coverStyles[style] + "-" + text.trim().replace(/[\\/:*?"<>|\s]+/g, "-").slice(0, 80) + ".png";

  async function download() {
    if (!preview) return;
    if (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) && navigator.share && navigator.canShare) {
      try {
        const file = new File([preview.blob], filename, { type: "image/png" });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file] });
          return;
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    const link = document.createElement("a");
    link.download = filename;
    link.href = preview.url;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setStatus("未保存时，请长按或右键图片保存");
  }

  return (
    <dialog ref={dialog} onCancel={onClose} aria-labelledby="cover-heading" className="m-auto max-h-[90dvh] w-[94vw] max-w-[680px] overflow-y-auto rounded-2xl bg-white p-5 text-[#193339] backdrop:bg-black/40 sm:p-7">
      <div className="flex items-center justify-between">
        <h2 id="cover-heading" className="text-lg font-bold">小宣封面生成器</h2>
        <button type="button" onClick={onClose} className="min-h-11 rounded-lg px-3 text-sm transition hover:bg-neutral-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b34030]">关闭</button>
      </div>
      <canvas ref={canvas} width={1800} height={766} hidden />
      {preview && <img src={preview.url} alt="封面预览，可长按保存" className="mt-3 w-full rounded-lg" />}
      <p className="mt-2 text-center text-xs text-neutral-500">手机可长按图片保存</p>
      <fieldset className="mt-5">
        <legend className="mb-2 text-sm font-medium">封面风格</legend>
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(coverStyles) as CoverStyle[]).map(item => (
            <button key={item} type="button" aria-pressed={style === item} onClick={() => setStyle(item)}
              className="flex min-h-[92px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border border-[#ded9d0] p-2 text-sm transition hover:border-[#b34030] hover:bg-[#faf6ef] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b34030] aria-pressed:border-[#b34030] aria-pressed:bg-[#faf6ef] aria-pressed:font-bold">
              <img src={coverImage("talk", item)} alt="" className={`h-12 w-14 rounded ${item === "party" ? "object-cover" : "object-contain"}`} />
              <span>{coverStyles[item]}</span>
            </button>
          ))}
        </div>
        {style === "party" ? <p className="mt-2 text-xs leading-5 text-[#6b5b48]">红金庄重版式，适合党建、会议、述职和专题学习</p> : (scene !== "talk" && scene !== "meeting") ? <p className="mt-2 text-xs text-[#566b64]">此场景两版共用插画</p> : null}
      </fieldset>
      <details className="mt-4">
        <summary className="mb-2 cursor-pointer text-sm font-medium">{style === "party" ? "封面栏目" : "场景插画"} · {scenes[scene]}</summary>
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
          {(Object.keys(scenes) as Scene[]).map(item => (
            <button key={item} type="button" aria-pressed={scene === item} onClick={() => { stopSuggestion(); setSubject(""); setScene(item); }}
              className="min-h-11 rounded-lg border border-[#d1dcd5] text-sm aria-pressed:border-[#287874] aria-pressed:bg-[#e7f3ef] aria-pressed:font-bold">
              {scenes[item]}
            </button>
          ))}
        </div>
      </details>
      <div className="mt-4 flex items-center justify-between text-sm">
        <label htmlFor="cover-title">封面标题</label>
        <div className="flex gap-2">
          <button type="button" className="min-h-10 px-2 text-[#286b60]" disabled={!text.trim()} onClick={() => generate("title")}>优化标题</button>
          <button type="button" className="min-h-10 rounded-lg bg-[#e5f2ed] px-3 font-semibold text-[#286b60]" disabled={!text.trim()} onClick={() => generate("cover")}>优化封面</button>
        </div>
      </div>
      <textarea id="cover-title" rows={2} maxLength={300} value={text}
        onChange={event => { stopSuggestion(); setText(event.target.value); setSubject(""); }} placeholder="输入短标题，可手动换行"
        className="mt-2 w-full resize-none rounded-lg border border-[#d1dcd5] p-3 text-base disabled:bg-gray-100" />
      <p className="text-xs text-[#566b64]">仅修改封面，建议用两行短标题</p>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <span role="status" className="text-sm text-[#566b64]">{artError ? "插画加载失败，请重试" : exportError ? "生成失败，请重新选择插画" : status || "PNG · 1800 × 766"}</span>
        <button type="button" disabled={!preview || !text.trim()} onClick={download}
          className="min-h-11 rounded-lg bg-[#286b60] px-6 text-sm font-semibold text-white disabled:opacity-45">下载封面</button>
      </div>
    </dialog>
  );
}

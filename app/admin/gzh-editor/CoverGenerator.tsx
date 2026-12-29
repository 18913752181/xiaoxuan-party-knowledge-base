import { useEffect, useRef, useState } from "react";

import { coverImage, coverStyles, type CoverStyle, chooseScene, drawCover, scenes, type Scene } from "./cover";

export function CoverGenerator({ title, onClose }: { title: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const initial = title === "未命名文章" ? "" : title;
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
    if (art?.getAttribute("src") === imagePath) drawCover(canvas.current!, text, scene, art, subject);
  }, [text, scene, art, imagePath, subject]);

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

  function download() {
    const link = document.createElement("a");
    link.download = "小宣同志-" + coverStyles[style] + "-" + (text.trim().replace(/[\\/:*?"<>|\s]+/g, "-") || scenes[scene]) + ".png";
    link.href = canvas.current!.toDataURL("image/png");
    link.click();
  }

  return (
    <dialog ref={dialog} onCancel={onClose} aria-labelledby="cover-heading" className="m-auto max-h-[90dvh] w-[94vw] max-w-[680px] rounded-2xl bg-white p-5 text-[#193339] backdrop:bg-black/40 sm:p-7">
      <div className="flex items-center justify-between">
        <h2 id="cover-heading" className="text-lg font-bold">小宣封面生成器</h2>
        <button type="button" onClick={onClose} className="min-h-10 px-2 text-sm">关闭</button>
      </div>
      <canvas ref={canvas} width={1800} height={766} aria-label="封面预览" className="mt-3 w-full rounded-lg" />
      <fieldset className="mt-5">
        <legend className="mb-2 text-sm font-medium">封面风格</legend>
        <div className="grid grid-cols-2 gap-3">
          {(Object.keys(coverStyles) as CoverStyle[]).map(item => (
            <button key={item} type="button" aria-pressed={style === item} onClick={() => setStyle(item)}
              className="flex items-center gap-3 rounded-lg border border-[#ded9d0] p-2 text-sm aria-pressed:border-[#b34030] aria-pressed:bg-[#faf6ef] aria-pressed:font-bold">
              <img src={coverImage("talk", item)} alt="" className="h-16 w-16 rounded object-contain" />
              {coverStyles[item]}
            </button>
          ))}
        </div>
        {(scene !== "talk" && scene !== "meeting") && <p className="mt-2 text-xs text-[#566b64]">此场景两版共用插画</p>}
      </fieldset>
      <details className="mt-4">
        <summary className="mb-2 cursor-pointer text-sm font-medium">场景插画 · {scenes[scene]}</summary>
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
        <span role="status" className="text-sm text-[#566b64]">{artError ? "插画加载失败，请重试" : status || "PNG · 1800 × 766"}</span>
        <button type="button" disabled={art?.getAttribute("src") !== imagePath || !text.trim()} onClick={download}
          className="min-h-11 rounded-lg bg-[#286b60] px-6 text-sm font-semibold text-white disabled:opacity-45">下载封面</button>
      </div>
    </dialog>
  );
}

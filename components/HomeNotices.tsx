"use client";

import { useEffect, useState } from "react";

import { defaultNotices } from "@/lib/home-notices";

export default function HomeNotices() {
  const [notices, setNotices] = useState(defaultNotices);
  const [step, setStep] = useState(0);
  const index = step % notices.length;
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch("/api/home-notices", { cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const next = await response.json();
        if (controller.signal.aborted || !Array.isArray(next)) return;
        setNotices(current => JSON.stringify(current) === JSON.stringify(next) ? current : next);
      } catch {
        // Keep the last successful announcements during a network interruption.
      }
    }
    void refresh();
    const interval = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  useEffect(() => {
    if (notices.length < 2 || paused || hovered || focused) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motion.matches) return;
    const timer = window.setTimeout(() => setStep(value => value + 1), 5000);
    return () => window.clearTimeout(timer);
  }, [index, notices, paused, hovered, focused]);

  if (!notices.length) return null;
  const current = notices[index];
  const previous = notices[(index + notices.length - 1) % notices.length];
  return (
    <aside aria-label="平台公告" className="mx-auto max-w-6xl px-5 pb-5 lg:px-8">
      <div className="flex min-h-12 items-center gap-1 rounded-xl bg-[#faf6ed] px-3 text-sm text-[#594c39]"
        onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
        <span className="flex shrink-0 items-center gap-1 font-semibold text-[#956320]">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 9h5l10-5v16L8 15H3zM8 9v6l2 5H6l-2-5M21 9v6" />
          </svg>
          公告
        </span>
        <a href={current.href || undefined} className="min-w-0 flex-1 overflow-hidden leading-6"
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
          <span key={index} className={step && notices.length > 1 ? "home-notice-roll block h-6" : "block h-6"}>
            <span className={step && notices.length > 1 ? "block truncate" : "hidden"} aria-hidden="true">{previous.title}</span>
            <span className="block truncate">{current.title}</span>
          </span>
        </a>
        {notices.length > 1 && <>
        <button type="button" aria-label={paused ? "继续滚动" : "暂停滚动"} className="grid h-11 w-8 shrink-0 place-items-center text-[#8e7655] motion-reduce:hidden" onClick={() => setPaused(!paused)}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d={paused ? "M4 2v12l10-6z" : "M4 3h2v10H4zm6 0h2v10h-2z"} />
          </svg>
        </button>
        <button type="button" className="grid h-11 w-8 shrink-0 place-items-center text-[#8e7655]" aria-label="下一条公告" onClick={() => setStep(value => value + 1)}>
          <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" fill="none" strokeWidth="1.6" aria-hidden="true"><path d="m5 3 5 5-5 5" /></svg>
        </button>
        </>}
      </div>
    </aside>
  );
}

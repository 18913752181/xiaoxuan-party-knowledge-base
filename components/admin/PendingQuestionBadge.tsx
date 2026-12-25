"use client";

import { useEffect, useState } from "react";

const requestTimeoutMs = 8000;

/**
 * 问题数量只是后台首页的辅助信息，不能阻塞资料管理入口渲染。
 * 接口失败、返回异常或超时时仅隐藏角标，内容框始终保持可用。
 */
export default function PendingQuestionBadge() {
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    let activeController: AbortController | undefined;
    let mounted = true;

    async function readPendingCount() {
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;
      const timeout = window.setTimeout(() => controller.abort(), requestTimeoutMs);

      try {
        const response = await fetch("/api/admin/questions", {
          cache: "no-store",
          signal: controller.signal
        });
        if (!response.ok) throw new Error("问题数量读取失败");

        const rows: unknown = await response.json();
        if (!mounted || controller.signal.aborted) return;
        setPendingCount(Array.isArray(rows)
          ? rows.filter((item) =>
              item !== null &&
              typeof item === "object" &&
              "status" in item &&
              item.status !== "processed"
            ).length
          : 0);
      } catch {
        if (mounted && activeController === controller) setPendingCount(0);
      } finally {
        window.clearTimeout(timeout);
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") void readPendingCount();
    }

    void readPendingCount();
    window.addEventListener("focus", readPendingCount);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      mounted = false;
      activeController?.abort();
      window.removeEventListener("focus", readPendingCount);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  if (pendingCount < 1) return null;

  return (
    <span
      aria-label={`${pendingCount} 个未处理问题`}
      title={`${pendingCount} 个未处理问题`}
      className="absolute right-4 top-4 flex h-7 min-w-7 items-center justify-center rounded-full bg-[#b85c4b] px-2 text-xs font-semibold leading-none text-white"
    >
      {pendingCount}
    </span>
  );
}

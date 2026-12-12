"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { beijingDay } from "@/lib/beijing-day";

const key = "xiaoxuan.visit";

export function SiteVisit() {
  const pathname = usePathname();
  useEffect(() => {
    if (!pathname || pathname === "/admin" || pathname.startsWith("/admin/")) return;
    async function record() {
      try {
        const { date } = beijingDay();
        const previous = JSON.parse(localStorage.getItem(key) || "null");
        if (previous?.date === date && previous.sent) return;
        const id = previous?.date === date ? previous.id : crypto.randomUUID();
        localStorage.setItem(key, JSON.stringify({ date, id, sent: false }));
        const response = await fetch("/api/site-visit", {
          method: "POST", body: JSON.stringify({ id }),
          headers: { "Content-Type": "application/json" }, keepalive: true
        });
        if (response.ok && beijingDay().date === date) {
          localStorage.setItem(key, JSON.stringify({ date, id, sent: true }));
        }
      } catch {
        // A failed visit measurement must not interfere with navigation.
      }
    }
    void record();
    const onVisible = () => { if (document.visibilityState === "visible") void record(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [pathname]);
  return null;
}


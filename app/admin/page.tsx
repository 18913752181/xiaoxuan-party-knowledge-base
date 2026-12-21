"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type PointerEvent } from "react";

type BusinessMetrics = { loggedIn: number | null; buyers: number | null; revenueCents: number | null };

function BusinessOverview() {
  const [metrics, setMetrics] = useState<(Record<"today" | "week" | "month", BusinessMetrics> & { totalUsers: number | null; totalRevenueCents: number | null }) | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/business-overview", { signal: controller.signal, cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (!controller.signal.aborted) setMetrics(data); })
      .catch(() => {})
      .finally(() => { if (!controller.signal.aborted) setLoaded(true); });
    return () => controller.abort();
  }, []);

  const number = (value?: number | null) => value == null
    ? loaded ? "暂无数据" : "…"
    : value.toLocaleString("zh-CN");
  const money = (cents?: number | null) => cents == null ? number() : (cents / 100)
    .toLocaleString("zh-CN", { style: "currency", currency: "CNY" });
  const periods = [["today", "今日"], ["week", "本周"], ["month", "本月"]] as const;

  return (
    <section aria-label="经营分析" className="mb-3 grid gap-1 border-b border-[#e4ded2] pb-2 text-xs text-[#596b61]">
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 tabular-nums">
          <h2 className="font-semibold">经营分析</h2>
          <span>上线以来总用户数 <strong>{number(metrics?.totalUsers)}</strong></span>
          <span>总收入 <strong>{money(metrics?.totalRevenueCents)}</strong></span>
        </div>
        <a href="/api/admin/business-overview?format=xlsx" className="font-medium underline underline-offset-2">导出 Excel</a>
      </div>
      {periods.map(([key, label]) => {
        const row = metrics?.[key];
        const revenue = money(row?.revenueCents);
        return (
          <div key={key} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 tabular-nums">
            <strong>{label}</strong>
            <span title="统计期内有登录记录的账号去重">登录用户 {number(row?.loggedIn)}</span>
            <span title="统计期内成功支付会员订单的账号去重">购买会员 {number(row?.buyers)}</span>
            <span title="按付款时间统计会员和资料实付金额，排除内部账号及退款订单">实际收入 {revenue}</span>
          </div>
        );
      })}
    </section>
  );
}

const orderKey = "xiaoxuan.admin.home.order";

const links = [
  {
    href: "/admin/gzh-editor",
    title: "公众号排版",
    description: "粘贴文章，自动套用小宣同志主题，检查后复制到公众号后台。"
  },
  {
    href: "/admin/production",
    title: "资料生产中心",
    description: "发现候选资源，核验来源与授权，审核后发布。"
  },
  {
    href: "/admin/work-cat",
    title: "工作小猫",
    description: "查看 Dimmo 今日接待、待小宣回复的专业问题与用户留言。"
  },
  {
    href: "/admin/dimmo-expressions",
    title: "Dimmo 表情库",
    description: "维护成年 Dimmo 与煤球小黑猫的图片、标签、排序和发布状态。"
  },
  {
    href: "/admin/education-bases",
    title: "教育基地",
    description: "维护红色教育基地的分类、介绍、地址、坐标和发布状态。"
  },
  {
    href: "/admin/new",
    title: "新增资料",
    description: "上传资料文件，补充知识说明，保存为可下载、可检索、可关联的资料节点。"
  },
  {
    href: "/admin/materials",
    title: "资料列表",
    description: "查看、预览、编辑和删除所有本地 content 资料。"
  },
  {
    href: "/admin/topics",
    title: "专题管理",
    description: "新增专题，或修改现有专题名称，并同步更新资料专题字段。"
  },
  {
    href: "/admin/work-panorama",
    title: "工作全景管理",
    description: "新增、修改或删除工作层级和下级分类，并维护专题地图结构。"
  },
  {
    href: "/admin/questions",
    title: "问题管理",
    description: "查看前台收集的问题，填写小宣的回答，并决定是否在前台公开。"
  },
  {
    href: "/admin/orders",
    title: "订单管理",
    description: "查看微信支付订单、支付状态和会员到期时间。"
  },
  {
    href: "/admin/stats",
    title: "数据统计",
    description: "下载、收藏、登录、会员与赞赏数据汇总，附明细表和资料排行 TOP10。"
  },
  {
    href: "/",
    title: "返回前台",
    description: "回到小宣资料库首页。"
  }
];

export default function AdminPage() {
  const [items, setItems] = useState(links);
  const [sorting, setSorting] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [target, setTarget] = useState("");
  const [pendingCount, setPendingCount] = useState(0);
  const drag = useRef<{ source: string; pointer: number; x: number; y: number; frame: number } | null>(null);

  useEffect(() => {
    let controller: AbortController | undefined;
    async function readPendingCount() {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const response = await fetch("/api/admin/questions", { cache: "no-store", signal: request.signal });
        if (!response.ok) return;
        const rows: unknown = await response.json();
        if (request.signal.aborted) return;
        setPendingCount(Array.isArray(rows)
          ? rows.filter((item) => item && typeof item === "object" && "status" in item && item.status !== "processed").length
          : 0);
      } catch {}
    }
    void readPendingCount();
    window.addEventListener("focus", readPendingCount);
    return () => {
      controller?.abort();
      window.removeEventListener("focus", readPendingCount);
    };
  }, []);

  useEffect(() => {
    if (sorting) return;
    let controller: AbortController | undefined;
    async function readOrder() {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const response = await fetch("/api/admin/home-order", { cache: "no-store", signal: request.signal });
        if (!response.ok) return;
        const { order } = await response.json();
        if (request.signal.aborted) return;
        const saved: unknown = order ?? JSON.parse(localStorage.getItem(orderKey) || "[]");
        if (!Array.isArray(saved)) return;
        const byHref = new Map(links.map((item) => [item.href, item]));
        const ordered = Array.from(new Set(saved)).flatMap((href) => {
          const item = byHref.get(href);
          return item ? [item] : [];
        });
        setItems([...ordered, ...links.filter((item) => !ordered.includes(item))]);
      } catch {}
    }
    void readOrder();
    window.addEventListener("focus", readOrder);
    return () => {
      controller?.abort();
      window.removeEventListener("focus", readOrder);
    };
  }, [sorting]);

  useEffect(() => () => { if (drag.current) cancelAnimationFrame(drag.current.frame); }, []);

  function move(source: string, destination: string) {
    setItems((current) => {
      const from = current.findIndex((item) => item.href === source);
      const to = current.findIndex((item) => item.href === destination);
      if (from < 0 || to < 0 || from === to) return current;
      const next = [...current];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  }

  function targetAt(x: number, y: number) {
    return document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-admin-sort-item]")?.dataset.adminSortItem || "";
  }

  function startDrag(event: PointerEvent<HTMLButtonElement>, source: string) {
    if (event.button !== 0 || savingOrder || drag.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const current = { source, pointer: event.pointerId, x: event.clientX, y: event.clientY, frame: 0 };
    drag.current = current;
    function track() {
      const edge = 72;
      if (current.y < edge) window.scrollBy(0, -10);
      if (current.y > window.innerHeight - edge) window.scrollBy(0, 10);
      setTarget(targetAt(current.x, current.y));
      current.frame = requestAnimationFrame(track);
    }
    current.frame = requestAnimationFrame(track);
  }

  function endDrag(event: PointerEvent<HTMLButtonElement>, dropped: boolean) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    cancelAnimationFrame(current.frame);
    drag.current = null;
    setTarget("");
    if (dropped) move(current.source, targetAt(event.clientX, event.clientY));
  }

  async function toggleSorting() {
    setOrderError("");
    if (!sorting) {
      setSorting(true);
      return;
    }
    setSavingOrder(true);
    try {
      const response = await fetch("/api/admin/home-order", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order: items.map((item) => item.href) })
      });
      if (!response.ok) throw new Error("排序保存失败，请重试");
      setSorting(false);
    } catch {
      setOrderError("排序保存失败，请重试");
    } finally {
      setSavingOrder(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f7f4ed] px-6 py-12 text-[#2f3732]">
      <div className="mx-auto max-w-5xl">
        <BusinessOverview />
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm font-medium text-[#6f8f7e]">后台管理</p>
          <button type="button" aria-pressed={sorting} disabled={savingOrder} onClick={toggleSorting} className="min-h-11 rounded-full border border-[#ddd5c8] bg-white px-5 text-sm font-medium text-[#465c50]">
            {savingOrder ? "保存中…" : sorting ? "完成" : "排序"}
          </button>
        </div>
        {orderError ? <p role="alert" className="mt-2 text-sm text-red-700">{orderError}</p> : null}
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">资料管理中心</h1>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((item, index) => sorting ? (
            <div key={item.href} data-admin-sort-item={item.href} className={`flex items-center gap-3 rounded-2xl border bg-white p-6 shadow-sm ${target === item.href ? "border-[#6f8f7e] ring-1 ring-[#6f8f7e]" : "border-[#e4ded2]"}`}>
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-semibold">{item.title}</h2>
                <p className="mt-3 text-sm leading-7 text-[#717b75]">{item.description}</p>
              </div>
              <button type="button" aria-label={`调整${item.title}的顺序，可拖动或使用上下方向键`}
                className="flex h-11 w-11 shrink-0 touch-none cursor-grab select-none items-center justify-center rounded-lg bg-[#f3efe8] text-lg text-[#596b61] active:cursor-grabbing"
                onPointerDown={(event) => startDrag(event, item.href)}
                onPointerMove={(event) => {
                  const current = drag.current;
                  if (current?.pointer === event.pointerId) { current.x = event.clientX; current.y = event.clientY; }
                }}
                onPointerUp={(event) => endDrag(event, true)}
                onPointerCancel={(event) => endDrag(event, false)}
                onLostPointerCapture={(event) => endDrag(event, false)}
                onKeyDown={(event) => {
                  if (savingOrder || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
                  event.preventDefault();
                  const adjacent = items[index + (event.key === "ArrowUp" ? -1 : 1)];
                  if (adjacent) move(item.href, adjacent.href);
                }}>
                <span aria-hidden="true">☰</span>
              </button>
            </div>
          ) : (
            <Link key={item.href} href={item.href} className="relative rounded-2xl border border-[#e4ded2] bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:border-[#90a99a]">
              {item.href === "/admin/questions" && pendingCount > 0 ? (
                <span
                  aria-label={`${pendingCount} 个未处理问题`}
                  title={`${pendingCount} 个未处理问题`}
                  className="absolute right-4 top-4 flex h-7 min-w-7 items-center justify-center rounded-full bg-[#b85c4b] px-2 text-xs font-semibold leading-none text-white"
                >
                  {pendingCount}
                </span>
              ) : null}
              <h2 className="text-xl font-semibold">{item.title}</h2>
              <p className="mt-3 text-sm leading-7 text-[#717b75]">{item.description}</p>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}

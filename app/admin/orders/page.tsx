"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { OrderOverview, OrderStatsGroup } from "@/lib/admin-order-stats";

type Order = {
  id: string;
  kind: "membership" | "single" | "pair" | "bundle";
  out_trade_no: string;
  email?: string;
  user_id?: string;
  offline?: boolean;
  testOrder?: boolean;
  internal?: boolean;
  description?: string;
  first_material?: string;
  second_material?: string;
  amount_total: number;
  status: string;
  wechat_transaction_id?: string;
  paid_at?: string;
  member_expires_at?: string;
  created_at: string;
};

const statusText: Record<string, string> = {
  pending: "待支付", paid: "已支付", closed: "已关闭", failed: "下单失败", refunded: "已退款"
};

const orderType = { membership: "会员", single: "单份资料", pair: "双份资料", bundle: "资料包" };
const money = (cents: number) => "¥" + (cents / 100).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function OrderSummary({ stats }: { stats: OrderOverview }) {
  const groups: Array<{ label: string; data: OrderStatsGroup; membership?: boolean }> = [
    { label: "年费会员", data: stats.annual, membership: true },
    { label: "月费会员", data: stats.monthly, membership: true },
    { label: "单份资料", data: stats.single },
    { label: "多份资料", data: stats.pair },
    { label: "资料包", data: stats.bundle }
  ];
  if (stats.quarterly.orders) groups.push({ label: "季费会员", data: stats.quarterly, membership: true });
  if (stats.otherMembership.orders) groups.push({ label: "其他会员", data: stats.otherMembership, membership: true });
  return (
    <section className="mt-7" aria-label="订单收入统计">
      <div className="rounded-2xl border border-[#e5ded2] bg-white px-5 py-5 sm:px-6">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <dt className="text-sm text-[#59625d]">累计实际收入</dt>
            <dd className="mt-2 text-2xl font-semibold tabular-nums sm:text-3xl">{money(stats.revenue)}</dd>
          </div>
          <div>
            <dt className="text-sm text-[#59625d]">本月实际收入</dt>
            <dd className="mt-2 text-2xl font-semibold tabular-nums sm:text-3xl">{money(stats.monthRevenue)}</dd>
          </div>
          <div className="rounded-xl bg-[#edf5ef] px-3 py-2">
            <dt className="text-sm font-medium text-[#38634c]">累计已支付</dt>
            <dd className="mt-2 text-2xl font-semibold tabular-nums text-[#38634c]">{stats.orders.toLocaleString("zh-CN")} 笔</dd>
          </div>
          <div className="rounded-xl bg-[#edf5ef] px-3 py-2">
            <dt className="text-sm font-medium text-[#38634c]">本月已支付</dt>
            <dd className="mt-2 text-2xl font-semibold tabular-nums text-[#38634c]">{stats.monthPaidOrders.toLocaleString("zh-CN")} 笔</dd>
          </div>
        </dl>
        {stats.retainedRefundRevenue > 0 ? <p className="mt-4 text-sm text-[#59625d]">累计收入含部分退款后留存 {money(stats.retainedRefundRevenue)}</p> : null}
        <p className="mt-4 text-xs text-neutral-500">总订单 {stats.totalOrders.toLocaleString("zh-CN")} 笔 · 本月新建订单 {stats.monthOrders.toLocaleString("zh-CN")} 笔</p>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-[#eee8df] pt-5 lg:grid-cols-4">
          {groups.map(({ label, data, membership }) => (
            <div key={label}>
              <dt className="text-sm text-[#59625d]">{label}</dt>
              <dd className="mt-2 text-xl font-semibold tabular-nums">
                {membership ? data.members.toLocaleString("zh-CN") + " 人" : data.orders.toLocaleString("zh-CN") + " 次"}
              </dd>
              {membership ? <dd className="mt-1 text-xs text-neutral-500">{data.orders.toLocaleString("zh-CN")} 笔订单</dd> : null}
              <dd className="mt-2 text-sm tabular-nums">{money(data.revenue)}</dd>
            </div>
          ))}
        </dl>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-neutral-500">与经营分析使用相同统计口径：本月实收按北京时间支付时间统计，累计实收包含部分退款后的留存金额。付费套餐及已支付订单统计排除内部账号和已退款订单，测试订单只计笔数，收入为零。新建订单按创建时间统计。</p>
    </section>
  );
}

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [view, setView] = useState<"paid" | "all">("paid");
  const [stats, setStats] = useState<OrderOverview | null>(null);
  const [message, setMessage] = useState("正在读取订单…");

  useEffect(() => {
    const controller = new AbortController();
    setOrders([]);
    setMessage("正在读取订单…");
    fetch("/api/admin/orders" + (view === "paid" ? "?status=paid" : ""), { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "订单读取失败。");
        if (controller.signal.aborted) return;
        setOrders(data.orders || []);
        setStats(data.stats);
        setMessage("");
      })
      .catch((error) => { if (!controller.signal.aborted) setMessage(error.message); });
    return () => controller.abort();
  }, [view]);

  return (
    <main className="min-h-screen bg-[#f7f4ed] px-5 py-10 text-[#303731]">
      <div className="mx-auto max-w-7xl">
        <Link href="/admin" className="text-sm text-[#6f8f7e]">返回后台</Link>
        <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold">订单管理</h1>
            <p className="mt-3 text-sm text-neutral-500">显示最近 {orders.length} 笔{view === "paid" ? "已支付订单" : "订单"}</p>
          </div>
        </div>
        {message ? <p className="mt-6 rounded-xl bg-white p-4 text-sm text-[#a64550]">{message}</p> : null}
        {stats ? <OrderSummary stats={stats} /> : null}
        <div className="mt-7 flex flex-wrap items-center gap-2" aria-label="订单筛选">
          {(["paid", "all"] as const).map((value) => (
            <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)}
              className={`rounded-full border px-4 py-2 text-sm font-medium ${view === value
                ? "border-[#6f8f7e] bg-[#e5f0e9] text-[#38634c]" : "border-[#e5ded2] bg-white text-[#59625d]"}`}>
              {value === "paid" ? "已支付订单" : "全部订单"}
            </button>
          ))}
        </div>
        <div className="mt-3 overflow-x-auto rounded-2xl border border-[#e5ded2] bg-white">
          <table className="min-w-[1050px] w-full text-left text-sm">
            <thead className="bg-[#f0ece4] text-[#59625d]">
              <tr>
                <th className="px-4 py-4">订单号</th><th className="px-4 py-4">用户邮箱 / ID</th>
                <th className="px-4 py-4">购买内容</th>
                <th className="px-4 py-4">金额</th><th className="px-4 py-4">支付状态</th>
                <th className="px-4 py-4">创建时间</th><th className="px-4 py-4">支付时间</th>
                <th className="px-4 py-4">会员到期时间</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eee8df]">
              {!orders.length && !message && <tr><td colSpan={8} className="px-4 py-8 text-center text-neutral-500">暂无{view === "paid" ? "已支付" : ""}订单</td></tr>}
              {orders.map((order) => (
                <tr key={order.kind + ":" + order.id} className={order.status === "paid" ? "bg-[#f5faf6]" : ""}>
                  <td className="px-4 py-4 font-mono text-xs">{order.out_trade_no}</td>
                  <td className="max-w-[18rem] break-all px-4 py-4">
                    {order.offline ? "线下收款" : order.email || order.user_id || "-"}
                    {order.testOrder ? <p className="mt-1 text-xs text-[#8a6b50]">测试订单 · 不计入收入</p> : null}
                    {order.internal ? <p className="mt-1 text-xs text-[#8a6b50]">内部账号 · 不计入统计</p> : null}
                  </td>
                  <td className="min-w-36 px-4 py-4">
                    <span className="font-medium">{orderType[order.kind]}</span>
                    {order.kind === "membership" && order.description ? <p className="mt-1 text-neutral-600">{order.description}</p> : null}
                    {order.first_material ? <p className="mt-1 break-words text-neutral-600">{order.first_material}</p> : null}
                    {order.second_material ? <p className="mt-1 break-words text-neutral-600">{order.second_material}</p> : order.kind === "pair" && order.status === "paid" ? <p className="mt-1 text-neutral-500">第二份待领取</p> : null}
                  </td>
                  <td className={`px-4 py-4 tabular-nums ${order.status === "paid" ? "font-semibold text-[#38634c]" : "text-neutral-500"}`}>{money(order.amount_total)}</td>
                  <td className="px-4 py-4"><span className={`rounded-full px-3 py-1 ${order.status === "paid" ? "bg-[#e5f0e9] text-[#4b755f]" : "bg-[#f5eee6] text-[#8a6b50]"}`}>{statusText[order.status] || order.status}</span></td>
                  <td className="px-4 py-4">{new Date(order.created_at).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}</td>
                  <td className="px-4 py-4">{order.paid_at ? new Date(order.paid_at).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" }) : "-"}</td>
                  <td className="px-4 py-4">{order.member_expires_at || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}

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
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-sm text-[#59625d]">累计实收</h2>
            <p className="mt-2 text-3xl font-semibold tabular-nums">{money(stats.revenue)}</p>
          </div>
          <p className="text-sm text-neutral-500">{stats.orders.toLocaleString("zh-CN")} 笔已支付订单</p>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-[#eee8df] pt-5">
          <div>
            <dt className="text-sm text-[#59625d]">总订单</dt>
            <dd className="mt-2 text-xl font-semibold tabular-nums">{stats.totalOrders.toLocaleString("zh-CN")} 笔</dd>
          </div>
          <div>
            <dt className="text-sm text-[#59625d]">本月订单</dt>
            <dd className="mt-2 text-xl font-semibold tabular-nums">{stats.monthOrders.toLocaleString("zh-CN")} 笔</dd>
            <dd className="mt-1 text-sm text-neutral-500">其中已支付 {stats.monthPaidOrders.toLocaleString("zh-CN")} 笔</dd>
          </div>
        </dl>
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
      <p className="mt-3 text-xs leading-relaxed text-neutral-500">订单按创建时间归入北京时间自然月，排除内部账号。实收及已支付统计排除退款订单。会员人数按各套餐付费账号去重，续费计入订单和收入。</p>
    </section>
  );
}

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [stats, setStats] = useState<OrderOverview | null>(null);
  const [message, setMessage] = useState("正在读取订单…");

  useEffect(() => {
    fetch("/api/admin/orders", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "订单读取失败。");
        setOrders(data.orders || []);
        setStats(data.stats);
        setMessage("");
      })
      .catch((error) => setMessage(error.message));
  }, []);

  return (
    <main className="min-h-screen bg-[#f7f4ed] px-5 py-10 text-[#303731]">
      <div className="mx-auto max-w-7xl">
        <Link href="/admin" className="text-sm text-[#6f8f7e]">返回后台</Link>
        <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold">订单管理</h1>
            <p className="mt-3 text-sm text-neutral-500">显示最近 {orders.length} 笔订单</p>
          </div>
        </div>
        {message ? <p className="mt-6 rounded-xl bg-white p-4 text-sm text-[#a64550]">{message}</p> : null}
        {stats ? <OrderSummary stats={stats} /> : null}
        <div className="mt-7 overflow-x-auto rounded-2xl border border-[#e5ded2] bg-white">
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
              {orders.map((order) => (
                <tr key={order.kind + ":" + order.id}>
                  <td className="px-4 py-4 font-mono text-xs">{order.out_trade_no}</td>
                  <td className="max-w-[18rem] break-all px-4 py-4">
                    {order.email || order.user_id || "-"}
                    {order.internal ? <p className="mt-1 text-xs text-[#8a6b50]">内部账号 · 不计入统计</p> : null}
                  </td>
                  <td className="min-w-36 px-4 py-4">
                    <span className="font-medium">{orderType[order.kind]}</span>
                    {order.kind === "membership" && order.description ? <p className="mt-1 text-neutral-600">{order.description}</p> : null}
                    {order.first_material ? <p className="mt-1 break-words text-neutral-600">{order.first_material}</p> : null}
                    {order.second_material ? <p className="mt-1 break-words text-neutral-600">{order.second_material}</p> : order.kind === "pair" && order.status === "paid" ? <p className="mt-1 text-neutral-500">第二份待领取</p> : null}
                  </td>
                  <td className="px-4 py-4">¥ {(order.amount_total / 100).toFixed(2)}</td>
                  <td className="px-4 py-4"><span className={`rounded-full px-3 py-1 ${order.status === "paid" ? "bg-[#e5f0e9] text-[#4b755f]" : "bg-[#f5eee6] text-[#8a6b50]"}`}>{statusText[order.status] || order.status}</span></td>
                  <td className="px-4 py-4">{new Date(order.created_at).toLocaleString("zh-CN")}</td>
                  <td className="px-4 py-4">{order.paid_at ? new Date(order.paid_at).toLocaleString("zh-CN") : "-"}</td>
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

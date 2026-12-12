import { businessWorkbook } from "@/lib/business-workbook";
import { NextResponse } from "next/server";
import { withAdmin } from "@/lib/admin-auth";
import { getInternalOrderUserIds, isInternalOrderEmail } from "@/lib/admin-order-stats";
import { beijingDay } from "@/lib/beijing-day";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

const planMonths: Readonly<Record<string, number>> = { monthly: 1, quarterly: 3, annual: 12 };

export const dynamic = "force-dynamic";

async function membershipOrders(admin: ReturnType<typeof getSupabaseAdmin>, day: ReturnType<typeof beijingDay>, now: string) {
  const excluded = await getInternalOrderUserIds(admin);
  const orders: MembershipOrder[] = [];

  let cursor = "";
  const pageSize = 500;
  for (;;) {
    let query = admin.from("membership_orders")
      .select("out_trade_no,user_id,email,plan_code,amount_total,paid_at,member_expires_at")
      .eq("status", "paid").lte("paid_at", now)
      .or(`paid_at.gte.${day.start},member_expires_at.gte.${day.date}`)
      .order("out_trade_no").limit(pageSize);
    if (cursor) query = query.gt("out_trade_no", cursor);
    const { data, error } = await query;
    if (error) throw error;
    for (const order of data) {
      if (excluded.has(order.user_id) || isInternalOrderEmail(order.email)) continue;
      orders.push(order);
    }
    if (data.length < pageSize) break;
    cursor = data[data.length - 1].out_trade_no;
  }
  return orders;
}

type MembershipOrder = { user_id: string; paid_at: string; member_expires_at: string | null; plan_code: string; amount_total: number };

function membershipMetrics(orders: MembershipOrder[], day: ReturnType<typeof beijingDay>, cutoff: number) {
  const buyers = new Set<string>();
  const active = new Map<string, { paidAt: number; cents: number }>();
  const start = Date.parse(day.start);
  for (const order of orders) {
    const paidAt = Date.parse(order.paid_at);
    if (paidAt >= cutoff) continue;
    if (paidAt >= start) buyers.add(order.user_id);
    const months = planMonths[order.plan_code];
    if (!months || !order.member_expires_at || order.member_expires_at < day.date) continue;
    const previous = active.get(order.user_id);
    if (!previous || paidAt > previous.paidAt) {
      active.set(order.user_id, { paidAt, cents: order.amount_total / months });
    }
  }
  return {
    buyers: buyers.size,
    monthlyCents: Math.round(Array.from(active.values()).reduce((sum, order) => sum + order.cents, 0))
  };
}

export const GET = withAdmin(async (request: Request) => {
  const now = new Date();
  const day = beijingDay(now);
  const admin = getSupabaseAdmin();
  if (new URL(request.url).searchParams.get("format") === "xlsx") {
    try {
      const dayMs = 86400000;
      const days = Array.from({ length: 30 }, (_, index) => beijingDay(new Date(now.getTime() - (29 - index) * dayMs)));
      const [visits, orders] = await Promise.all([
        admin.rpc("business_daily_visit_counts", { from_date: days[0].date, to_date: day.date }),
        membershipOrders(admin, days[0], now.toISOString())
      ]);
      const counts = new Map<string, number | null>(
        (visits.data || []).map((row: { visit_date: string; visitors: number | null }) => [row.visit_date, row.visitors])
      );
      const data = days.map((date) => {
        const cutoff = Math.min(Date.parse(date.start) + dayMs, now.getTime() + 1);
        const metrics = membershipMetrics(orders, date, cutoff);
        return { date: date.date, visitors: counts.get(date.date) ?? null, ...metrics };
      });
      const workbook = await businessWorkbook(data);
      return new NextResponse(new Uint8Array(workbook), { headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="business-${day.date}.xlsx"`,
        "Cache-Control": "private, no-store"
      } });
    } catch {
      return NextResponse.json({ error: "经营数据暂时无法导出，请稍后重试。" }, { status: 503 });
    }
  }
  const [visits, membership] = await Promise.allSettled([
    admin.from("daily_site_visitors").select("visitor_id", { count: "exact", head: true }).eq("visit_date", day.date),
    membershipOrders(admin, day, now.toISOString()).then((orders) => membershipMetrics(orders, day, now.getTime() + 1))
  ]);
  return NextResponse.json({
    visitors: visits.status === "fulfilled" && !visits.value.error ? visits.value.count : null,
    buyers: membership.status === "fulfilled" ? membership.value.buyers : null,
    monthlyCents: membership.status === "fulfilled" ? membership.value.monthlyCents : null
  }, { headers: { "Cache-Control": "private, no-store" } });
});

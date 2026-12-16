import { NextResponse } from "next/server";
import { withAdmin } from "@/lib/admin-auth";
import { getInternalOrderUserIds, isInternalOrderEmail } from "@/lib/admin-order-stats";
import { beijingDay } from "@/lib/beijing-day";
import { businessWorkbook } from "@/lib/business-workbook";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Order = { user_id: string; paid_at: string; amount_total: number; email?: string | null };
type OrderTable = "membership_orders" | "material_purchase_orders";
const dayMs = 86400000;

async function paidOrders(admin: ReturnType<typeof getSupabaseAdmin>, table: OrderTable, start: string | null, end: string, excluded: Set<string>) {
  const columns = "out_trade_no,user_id,paid_at,amount_total" + (table === "membership_orders" ? ",email" : "");
  const orders: Order[] = [];
  let cursor = "";
  for (;;) {
    let query = admin.from(table).select(columns).eq("status", "paid")
      .lte("paid_at", end).order("out_trade_no").limit(500);
    if (start) query = query.gte("paid_at", start);
    if (cursor) query = query.gt("out_trade_no", cursor);
    const { data, error } = await query;
    if (error) throw error;
    const page = data as unknown as (Order & { out_trade_no: string })[];
    orders.push(...page.filter((order) => !excluded.has(order.user_id) && !isInternalOrderEmail(order.email)));
    if (page.length < 500) return orders;
    cursor = page[page.length - 1].out_trade_no;
  }
}

async function loginEvents(admin: ReturnType<typeof getSupabaseAdmin>, start: string, end: string) {
  const events: { user_id: string; created_at: string }[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await admin.from("logins").select("user_id,created_at")
      .gte("created_at", start).lte("created_at", end).order("id").range(offset, offset + 499);
    if (error) throw error;
    events.push(...data);
    if (data.length < 500) return events;
  }
}

export const GET = withAdmin(async (request: Request) => {
  const now = new Date();
  const today = beijingDay(now);
  const weekday = (new Date(today.date + "T00:00:00Z").getUTCDay() + 6) % 7;
  const week = beijingDay(new Date(now.getTime() - weekday * dayMs));
  const month = beijingDay(new Date(today.date.slice(0, 7) + "-01T00:00:00+08:00"));
  const exporting = new URL(request.url).searchParams.get("format") === "xlsx";
  const days = Array.from({ length: 30 }, (_, i) => beijingDay(new Date(now.getTime() - (29 - i) * dayMs)));
  const from = exporting ? days[0] : month.start < week.start ? month : week;
  const admin = getSupabaseAdmin();
  const exclusions = getInternalOrderUserIds(admin);
  const [visits, membership, materials, logins, users, refunded] = await Promise.allSettled([
    admin.rpc("business_daily_visit_counts", { from_date: from.date, to_date: today.date }),
    exclusions.then((ids) => paidOrders(admin, "membership_orders", exporting ? from.start : null, now.toISOString(), ids)),
    exclusions.then((ids) => paidOrders(admin, "material_purchase_orders", exporting ? from.start : null, now.toISOString(), ids)),
    exporting ? Promise.resolve(null) : loginEvents(admin, from.start, now.toISOString()),
    exporting ? null : admin.from("profiles").select("id", { count: "exact", head: true }),
    exporting ? Promise.resolve(null) : admin.from("membership_orders")
      .select("amount_total,updated_at,raw_notification").eq("status", "refunded")
  ]);
  const visitsAvailable = visits.status === "fulfilled" && !visits.value.error;
  const counts = new Map<string, number>(visitsAvailable && visits.status === "fulfilled"
    ? (visits.value.data || []).map((row: { visit_date: string; visitors: number }) => [row.visit_date, Number(row.visitors)])
    : []);
  const members = membership.status === "fulfilled" ? membership.value : null;
  const purchases = materials.status === "fulfilled" ? materials.value : null;
  const orders = members && purchases ? [...members, ...purchases] : null;
  function totals(start: string, end: string) {
    const inPeriod = (order: Order) => {
      const date = beijingDay(new Date(order.paid_at)).date;
      return date >= start && date <= end;
    };
    const dailyVisits = Array.from(counts).filter(([date]) => date >= start && date <= end);
    return {
      visitors: visitsAvailable && dailyVisits.length ? dailyVisits.reduce((sum, [, count]) => sum + count, 0) : null,
      loggedIn: logins.status === "fulfilled" && logins.value ? new Set(logins.value.filter((event) => {
        const date = beijingDay(new Date(event.created_at)).date;
        return date >= start && date <= end;
      }).map((event) => event.user_id)).size : null,
      buyers: members ? new Set(members.filter(inPeriod).map((order) => order.user_id)).size : null,
      revenueCents: orders ? orders.filter(inPeriod).reduce((sum, order) => sum + order.amount_total, 0) : null
    };
  }

  // ---- 退款修正（仅总收入与今日收入，周/月口径保持不变）----
  // 已退款订单不在 paid 求和内。部分退款（如线下退一半）只退了部分金额，
  // 留存部分 amount_total − refund 仍属实际收入，加回总收入；
  // 退款按退款发生日（updated_at）从当日收入中扣减。
  type RefundedOrder = { amount_total: number; updated_at: string; raw_notification: Record<string, unknown> | null };
  const refundedOrders: RefundedOrder[] = refunded.status === "fulfilled" && Array.isArray(refunded.value?.data)
    ? refunded.value.data as RefundedOrder[] : [];
  const refundCentsOf = (order: RefundedOrder) => {
    const raw = order.raw_notification || {};
    const manual = Number(raw.refund_amount_cents);
    if (Number.isFinite(manual) && manual > 0) return Math.min(manual, order.amount_total);
    const wxRefund = Number((raw.amount as { refund?: number } | undefined)?.refund);
    if (Number.isFinite(wxRefund) && wxRefund > 0) return Math.min(wxRefund, order.amount_total);
    return order.amount_total; // 无备注按整单退款
  };
  const keptCents = refundedOrders.reduce((sum, order) => sum + (order.amount_total - refundCentsOf(order)), 0);
  const todayRefundCents = refundedOrders
    .filter((order) => beijingDay(new Date(order.updated_at)).date === today.date)
    .reduce((sum, order) => sum + refundCentsOf(order), 0);

  const headers = { "Cache-Control": "private, no-store" };
  if (exporting) {
    if (!visitsAvailable || !orders) {
      return NextResponse.json({ error: "经营数据暂时无法导出，请稍后重试。" }, { status: 503, headers });
    }
    const workbook = await businessWorkbook(days.map(({ date }) => ({ date, ...totals(date, date) })));
    return new NextResponse(new Uint8Array(workbook), { headers: {
      ...headers,
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="business-' + today.date + '.xlsx"'
    } });
  }
  const todayTotals = totals(today.date, today.date);
  return NextResponse.json({
    totalRevenueCents: orders ? orders.reduce((sum, order) => sum + order.amount_total, 0) + keptCents : null,
    totalUsers: users.status === "fulfilled" && !users.value?.error ? users.value?.count ?? null : null,
    today: { ...todayTotals, revenueCents: todayTotals.revenueCents == null ? null : todayTotals.revenueCents - todayRefundCents },
    week: totals(week.date, today.date),
    month: totals(month.date, today.date)
  }, { headers });
});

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

async function paidOrders(admin: ReturnType<typeof getSupabaseAdmin>, table: OrderTable, start: string, end: string, excluded: Set<string>) {
  const columns = "out_trade_no,user_id,paid_at,amount_total" + (table === "membership_orders" ? ",email" : "");
  const orders: Order[] = [];
  let cursor = "";
  for (;;) {
    let query = admin.from(table).select(columns).eq("status", "paid")
      .gte("paid_at", start).lte("paid_at", end).order("out_trade_no").limit(500);
    if (cursor) query = query.gt("out_trade_no", cursor);
    const { data, error } = await query;
    if (error) throw error;
    const page = data as unknown as (Order & { out_trade_no: string })[];
    orders.push(...page.filter((order) => !excluded.has(order.user_id) && !isInternalOrderEmail(order.email)));
    if (page.length < 500) return orders;
    cursor = page[page.length - 1].out_trade_no;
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
  const [visits, membership, materials] = await Promise.allSettled([
    admin.rpc("business_daily_visit_counts", { from_date: from.date, to_date: today.date }),
    exclusions.then((ids) => paidOrders(admin, "membership_orders", from.start, now.toISOString(), ids)),
    exclusions.then((ids) => paidOrders(admin, "material_purchase_orders", from.start, now.toISOString(), ids))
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
      buyers: members ? new Set(members.filter(inPeriod).map((order) => order.user_id)).size : null,
      revenueCents: orders ? orders.filter(inPeriod).reduce((sum, order) => sum + order.amount_total, 0) : null
    };
  }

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
  return NextResponse.json({
    today: totals(today.date, today.date),
    week: totals(week.date, today.date),
    month: totals(month.date, today.date)
  }, { headers });
});

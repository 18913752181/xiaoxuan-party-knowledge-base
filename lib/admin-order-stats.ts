import { getOfflineOrders } from "./offline-orders";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beijingMonthRange } from "@/lib/beijing-month";

export type PaidOrder = {
  out_trade_no: string;
  user_id: string;
  plan_code?: string | null;
  amount_total: number;
  paid_at: string;
  email?: string | null;
};

// Resolve the test account from its confirmed orders, even after an email change.
export async function getTestOrderUserIds(admin: SupabaseClient) {
  const { data, error } = await admin.from("material_purchase_orders").select("user_id")
    .in("out_trade_no", ["XM17983789390960C1EFEE60C50", "XM17983771458118F953132AA0C"]);
  if (error) throw error;
  return new Set<string>(data.map(order => order.user_id));
}

const internalOrderEmails = [
  "1743398170@qq.com",
  "965165971@qq.com",
  "elaine_yangwx@163.com",
  "xuanzhitechai@163.com",
  "xiaoxuanvvvip@163.com"
];

export function isInternalOrderEmail(email?: string | null) {
  return internalOrderEmails.includes(email?.trim().toLowerCase() || "");
}

export async function getInternalOrderUserIds(admin: SupabaseClient) {
  const filter = internalOrderEmails.map((email) => "email.ilike." + email.replaceAll("_", "\\_")).join(",");
  const { data, error } = await admin.from("profiles").select("id").or(filter);
  if (error) throw error;
  return new Set<string>((data || []).map((profile) => profile.id));
}

export type OrderStatsGroup = {
  members: number;
  orders: number;
  revenue: number;
};

export type OrderStats = {
  revenue: number;
  orders: number;
  annual: OrderStatsGroup;
  monthly: OrderStatsGroup;
  quarterly: OrderStatsGroup;
  otherMembership: OrderStatsGroup;
  single: OrderStatsGroup;
  pair: OrderStatsGroup;
  bundle: OrderStatsGroup;
};

type OrderTable = "membership_orders" | "material_purchase_orders";

export async function getPaidOrders(
  admin: SupabaseClient,
  table: OrderTable,
  start: string | null,
  end: string,
  excluded: ReadonlySet<string>
) {
  const columns = "out_trade_no,user_id,paid_at,amount_total" +
    (table === "membership_orders" ? ",email,plan_code" : "");
  const rows: PaidOrder[] = table === "material_purchase_orders"
    ? (await getOfflineOrders()).filter(order => Date.parse(order.paid_at) <= Date.parse(end)
      && (!start || Date.parse(order.paid_at) >= Date.parse(start)))
    : [];
  let cursor = "";
  const pageSize = 500;
  for (;;) {
    let query = admin.from(table).select(columns).eq("status", "paid")
      .lte("paid_at", end).order("out_trade_no", { ascending: true }).limit(pageSize);
    if (start) query = query.gte("paid_at", start);
    if (cursor) query = query.gt("out_trade_no", cursor);
    const { data, error } = await query;
    if (error) throw error;
    const page = (data || []) as unknown as PaidOrder[];
    rows.push(...page.filter((order) => !excluded.has(order.user_id) && !isInternalOrderEmail(order.email)));
    if (page.length < pageSize) return rows;
    cursor = page[page.length - 1].out_trade_no;
  }
}

export type RefundedOrder = {
  user_id: string;
  out_trade_no: string;
  amount_total: number;
  updated_at: string;
  raw_notification: Record<string, unknown> | null;
};

export async function getRefundedMembershipOrders(admin: SupabaseClient, tests: ReadonlySet<string>) {
  const orders: RefundedOrder[] = [];
  let cursor = "";
  for (;;) {
    let query = admin.from("membership_orders").select("user_id,out_trade_no,amount_total,updated_at,raw_notification")
      .eq("status", "refunded").order("out_trade_no").limit(500);
    if (cursor) query = query.gt("out_trade_no", cursor);
    const { data, error } = await query;
    if (error) throw error;
    const page = (data || []) as RefundedOrder[];
    orders.push(...page.filter(order => !tests.has(order.user_id)));
    if (page.length < 500) return orders;
    cursor = page[page.length - 1].out_trade_no;
  }
}

export function refundCentsOf(order: RefundedOrder) {
  const raw = order.raw_notification || {};
  const manual = Number(raw.refund_amount_cents);
  if (Number.isFinite(manual) && manual > 0) return Math.min(manual, order.amount_total);
  const wxRefund = Number((raw.amount as { refund?: number } | undefined)?.refund);
  if (Number.isFinite(wxRefund) && wxRefund > 0) return Math.min(wxRefund, order.amount_total);
  return order.amount_total;
}

export function getRetainedRefundRevenue(orders: RefundedOrder[]) {
  return orders.reduce((sum, order) => sum + (order.amount_total - refundCentsOf(order)), 0);
}

export function summarizePaidOrders(membership: PaidOrder[], materials: PaidOrder[], internalUserIds: ReadonlySet<string> = new Set(), tests: ReadonlySet<string> = new Set()): OrderStats {
  const included = (order: PaidOrder) => !internalUserIds.has(order.user_id) && !isInternalOrderEmail(order.email);
  const group = (): OrderStatsGroup => ({ members: 0, orders: 0, revenue: 0 });
  const stats: OrderStats = {
    revenue: 0, orders: 0,
    annual: group(), monthly: group(), quarterly: group(), otherMembership: group(),
    single: group(), pair: group(), bundle: group()
  };
  const members = {
    annual: new Set<string>(), monthly: new Set<string>(),
    quarterly: new Set<string>(), otherMembership: new Set<string>()
  };
  function add(target: OrderStatsGroup, order: PaidOrder) {
    target.orders++;
    const revenue = tests.has(order.user_id) ? 0 : order.amount_total;
    target.revenue += revenue;
    stats.orders++;
    stats.revenue += revenue;
  }
  for (const order of membership) {
    if (!included(order)) continue;
    const key = order.plan_code === "annual" || order.plan_code === "monthly" || order.plan_code === "quarterly"
      ? order.plan_code : "otherMembership";
    members[key].add(order.user_id);
    add(stats[key], order);
    stats[key].members = members[key].size;
  }
  for (const order of materials) {
    if (!included(order)) continue;
    add(order.amount_total === 390 ? stats.single : order.amount_total === 490 ? stats.pair : stats.bundle, order);
  }
  return stats;
}

export type OrderOverview = OrderStats & {
  totalOrders: number;
  monthOrders: number;
  monthPaidOrders: number;
  monthRevenue: number;
  retainedRefundRevenue: number;
};

async function countOrders(
  admin: SupabaseClient,
  table: "membership_orders" | "material_purchase_orders",
  excluded: ReadonlySet<string>,
  month?: ReturnType<typeof beijingMonthRange>
) {
  let query = admin.from(table).select("out_trade_no", { count: "exact", head: true });
  if (excluded.size) query = query.not("user_id", "in", "(" + Array.from(excluded).join(",") + ")");
  if (table === "membership_orders") {
    const emailFilters = internalOrderEmails.map((email) => "email.not.ilike." + email.replaceAll("_", "\\_"));
    query = query.or("email.is.null,and(" + emailFilters.join(",") + ")");
  }
  if (month) query = query.gte("created_at", month.start).lt("created_at", month.end);
  const { count, error } = await query;
  if (error) throw error;
  const offlineCount = table === "material_purchase_orders"
    ? (await getOfflineOrders()).filter(order => !month || (Date.parse(order.paid_at) >= Date.parse(month.start)
      && Date.parse(order.paid_at) < Date.parse(month.end))).length
    : 0;
  return (count ?? 0) + offlineCount;
}

export async function getOrderStats(admin: SupabaseClient, internalUserIds?: ReadonlySet<string>, testIds?: ReadonlySet<string>): Promise<OrderOverview> {
  const excluded = internalUserIds || await getInternalOrderUserIds(admin);
  const tests = testIds ?? await getTestOrderUserIds(admin);
  const now = new Date();
  const month = beijingMonthRange(now);
  const countBoth = async (range?: typeof month) => {
    const [membership, materials] = await Promise.all([
      countOrders(admin, "membership_orders", excluded, range),
      countOrders(admin, "material_purchase_orders", excluded, range)
    ]);
    return membership + materials;
  };
  const [membership, materials, totalOrders, monthOrders, refunded] = await Promise.all([
    getPaidOrders(admin, "membership_orders", null, now.toISOString(), excluded),
    getPaidOrders(admin, "material_purchase_orders", null, now.toISOString(), excluded),
    countBoth(), countBoth(month), getRefundedMembershipOrders(admin, tests)
  ]);
  const monthStart = Date.parse(month.start);
  const monthEnd = Date.parse(month.end);
  const inMonth = (order: PaidOrder) => {
    const paid = Date.parse(order.paid_at);
    return paid >= monthStart && paid < monthEnd;
  };
  const monthlyStats = summarizePaidOrders(membership.filter(inMonth), materials.filter(inMonth), excluded, tests);
  const paidStats = summarizePaidOrders(membership, materials, excluded, tests);
  const retainedRefundRevenue = getRetainedRefundRevenue(refunded);
  return {
    ...paidStats,
    revenue: paidStats.revenue + retainedRefundRevenue,
    retainedRefundRevenue,
    totalOrders,
    monthOrders,
    monthPaidOrders: monthlyStats.orders,
    monthRevenue: monthlyStats.revenue
  };
}

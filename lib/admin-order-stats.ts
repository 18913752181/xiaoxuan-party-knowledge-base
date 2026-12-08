import type { SupabaseClient } from "@supabase/supabase-js";
import { beijingMonthRange } from "@/lib/beijing-month";

type PaidOrder = {
  out_trade_no: string;
  user_id: string;
  plan_code?: string | null;
  amount_total: number;
  email?: string | null;
};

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

async function paidOrders(admin: SupabaseClient, table: string, columns: string) {
  const rows: PaidOrder[] = [];
  let cursor = "";
  const pageSize = 500;
  for (;;) {
    let query = admin.from(table).select(columns).eq("status", "paid")
      .order("out_trade_no", { ascending: true }).limit(pageSize);
    if (cursor) query = query.gt("out_trade_no", cursor);
    const { data, error } = await query;
    if (error) throw error;
    const page = (data || []) as unknown as PaidOrder[];
    rows.push(...page);
    if (page.length < pageSize) return rows;
    cursor = page[page.length - 1].out_trade_no;
  }
}

export function summarizePaidOrders(membership: PaidOrder[], materials: PaidOrder[], internalUserIds: ReadonlySet<string> = new Set()): OrderStats {
  const excluded = new Set(internalUserIds);
  for (const order of membership) {
    if (isInternalOrderEmail(order.email)) excluded.add(order.user_id);
  }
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
    target.revenue += order.amount_total;
    stats.orders++;
    stats.revenue += order.amount_total;
  }
  for (const order of membership) {
    if (excluded.has(order.user_id)) continue;
    const key = order.plan_code === "annual" || order.plan_code === "monthly" || order.plan_code === "quarterly"
      ? order.plan_code : "otherMembership";
    members[key].add(order.user_id);
    add(stats[key], order);
    stats[key].members = members[key].size;
  }
  for (const order of materials) {
    if (excluded.has(order.user_id)) continue;
    add(order.amount_total === 390 ? stats.single : order.amount_total === 490 ? stats.pair : stats.bundle, order);
  }
  return stats;
}

export type OrderOverview = OrderStats & {
  totalOrders: number;
  monthOrders: number;
  monthPaidOrders: number;
};

async function countOrders(
  admin: SupabaseClient,
  table: "membership_orders" | "material_purchase_orders",
  excluded: ReadonlySet<string>,
  month?: ReturnType<typeof beijingMonthRange>,
  paid = false
) {
  let query = admin.from(table).select("out_trade_no", { count: "exact", head: true });
  if (excluded.size) query = query.not("user_id", "in", "(" + Array.from(excluded).join(",") + ")");
  if (table === "membership_orders") {
    const emailFilters = internalOrderEmails.map((email) => "email.not.ilike." + email.replaceAll("_", "\\_"));
    query = query.or("email.is.null,and(" + emailFilters.join(",") + ")");
  }
  if (month) query = query.gte("created_at", month.start).lt("created_at", month.end);
  if (paid) query = query.eq("status", "paid");
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

export async function getOrderStats(admin: SupabaseClient, internalUserIds?: ReadonlySet<string>): Promise<OrderOverview> {
  const excluded = internalUserIds || await getInternalOrderUserIds(admin);
  const month = beijingMonthRange();
  const countBoth = async (range?: typeof month, paid = false) => {
    const [membership, materials] = await Promise.all([
      countOrders(admin, "membership_orders", excluded, range, paid),
      countOrders(admin, "material_purchase_orders", excluded, range, paid)
    ]);
    return membership + materials;
  };
  const [membership, materials, totalOrders, monthOrders, monthPaidOrders] = await Promise.all([
    paidOrders(admin, "membership_orders", "out_trade_no,user_id,email,plan_code,amount_total"),
    paidOrders(admin, "material_purchase_orders", "out_trade_no,user_id,amount_total"),
    countBoth(), countBoth(month), countBoth(month, true)
  ]);
  return { ...summarizePaidOrders(membership, materials, excluded), totalOrders, monthOrders, monthPaidOrders };
}

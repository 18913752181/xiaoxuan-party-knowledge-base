import type { SupabaseClient } from "@supabase/supabase-js";

type PaidOrder = {
  out_trade_no: string;
  user_id: string;
  plan_code?: string | null;
  amount_total: number;
};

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

export function summarizePaidOrders(membership: PaidOrder[], materials: PaidOrder[]): OrderStats {
  const group = (): OrderStatsGroup => ({ members: 0, orders: 0, revenue: 0 });
  const stats: OrderStats = {
    revenue: 0, orders: 0,
    annual: group(), monthly: group(), quarterly: group(), otherMembership: group(),
    single: group(), pair: group()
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
    const key = order.plan_code === "annual" || order.plan_code === "monthly" || order.plan_code === "quarterly"
      ? order.plan_code : "otherMembership";
    members[key].add(order.user_id);
    add(stats[key], order);
    stats[key].members = members[key].size;
  }
  for (const order of materials) {
    add(order.amount_total === 490 ? stats.pair : stats.single, order);
  }
  return stats;
}

export async function getOrderStats(admin: SupabaseClient) {
  const [membership, materials] = await Promise.all([
    paidOrders(admin, "membership_orders", "out_trade_no,user_id,plan_code,amount_total"),
    paidOrders(admin, "material_purchase_orders", "out_trade_no,user_id,amount_total")
  ]);
  return summarizePaidOrders(membership, materials);
}

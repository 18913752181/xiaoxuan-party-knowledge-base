import { getOfflineOrders } from "@/lib/offline-orders";
import { NextResponse } from "next/server";
import { applyAuthCookies, getServerSession } from "@/lib/server-auth";
import { getMembership } from "@/lib/membership";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { listContentUnits } from "@/lib/content-units";
import { getInternalOrderUserIds, getOrderStats, getTestOrderUserIds, isInternalOrderEmail } from "@/lib/admin-order-stats";
import { materialBundleName } from "@/lib/material-bundles";

export const dynamic = "force-dynamic";
const orderLimit = 500;

export async function GET(request: Request) {
  const session = await getServerSession();
  if (!session) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  const profile = await getMembership(session.user.id, session.accessToken);
  if (!profile.is_admin) return NextResponse.json({ error: "无权查看订单。" }, { status: 403 });
  const admin = getSupabaseAdmin();
  let testIds: Set<string>;
  let internalUserIds: Set<string>;
  try {
    [internalUserIds, testIds] = await Promise.all([getInternalOrderUserIds(admin), getTestOrderUserIds(admin)]);
  } catch (error) {
    console.error("Internal order accounts lookup failed", error);
    return NextResponse.json({ error: "订单统计暂时不可用，请稍后重试。" }, { status: 503 });
  }
  const paidOnly = new URL(request.url).searchParams.get("status") === "paid";
  let membershipQuery = admin.from("membership_orders")
    .select("id,out_trade_no,user_id,email,description,amount_total,status,wechat_transaction_id,paid_at,member_expires_at,created_at");
  let materialsQuery = admin.from("material_purchase_orders")
    .select("out_trade_no,user_id,first_slug,second_slug,bundle_key,amount_total,status,transaction_id,paid_at,created_at");
  if (paidOnly) {
    membershipQuery = membershipQuery.eq("status", "paid");
    materialsQuery = materialsQuery.eq("status", "paid");
  }
  const orderDate = paidOnly ? "paid_at" : "created_at";
  const [membership, materials, summary] = await Promise.all([
    (paidOnly ? membershipQuery.order("paid_at", { ascending: false, nullsFirst: false }) : membershipQuery).order("created_at", { ascending: false }).limit(orderLimit),
    (paidOnly ? materialsQuery.order("paid_at", { ascending: false, nullsFirst: false }) : materialsQuery).order("created_at", { ascending: false }).limit(orderLimit),
    getOrderStats(admin, internalUserIds, testIds).then((data) => ({ data, error: null })).catch((error: unknown) => ({ data: null, error }))
  ]);
  if (membership.error || materials.error || summary.error || !summary.data) {
    console.error("Admin order lookup failed", membership.error || materials.error || summary.error);
    return NextResponse.json({ error: "订单读取失败，请稍后重试。" }, { status: 500 });
  }

  const materialRows = materials.data || [];
  const userIds = Array.from(new Set(materialRows.map((order) => order.user_id)));
  const userLookups = [];
  for (let i = 0; i < userIds.length; i += 100) {
    userLookups.push(admin.from("profiles").select("id,email").in("id", userIds.slice(i, i + 100)));
  }
  const [units, profileResults] = await Promise.all([
    materialRows.length ? listContentUnits().catch(() => []) : [],
    Promise.all(userLookups)
  ]);
  const titles = new Map(units.map((unit) => [unit.slug, unit.meta.title]));
  const emails = new Map(profileResults.flatMap(({ data }) => (data || []).map((user) => [user.id, user.email] as const)));
  const offline = await getOfflineOrders();
  const orders = [
    ...offline.map(order => ({ ...order, id: order.out_trade_no, kind: "bundle", status: "paid",
      first_material: materialBundleName(order.amount_total, order.bundle_key),
      created_at: order.paid_at, offline: true, email: null, internal: false, testOrder: false })),
    ...(membership.data || []).map((order) => ({
      ...order, kind: "membership",
      testOrder: testIds.has(order.user_id),
      internal: internalUserIds.has(order.user_id) || isInternalOrderEmail(order.email)
    })),
    ...materialRows.map((order) => ({
      id: order.out_trade_no,
      out_trade_no: order.out_trade_no,
      kind: order.amount_total === 390 ? "single" : order.amount_total === 490 ? "pair" : "bundle",
      email: emails.get(order.user_id) || null,
      user_id: order.user_id,
      testOrder: testIds.has(order.user_id),
      internal: internalUserIds.has(order.user_id),
      first_material: materialBundleName(order.amount_total, order.bundle_key) || titles.get(order.first_slug) || order.first_slug,
      second_material: order.second_slug ? titles.get(order.second_slug) || order.second_slug : null,
      amount_total: order.amount_total,
      status: order.status,
      wechat_transaction_id: order.transaction_id,
      paid_at: order.paid_at,
      created_at: order.created_at
    }))
  ].sort((a, b) => (b[orderDate] ? Date.parse(b[orderDate]) : 0) - (a[orderDate] ? Date.parse(a[orderDate]) : 0) || Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, orderLimit);
  const response = NextResponse.json({ orders, stats: summary.data }, { headers: { "Cache-Control": "private, no-store" } });
  if (session.refreshedTokens) applyAuthCookies(response, session.refreshedTokens);
  return response;
}

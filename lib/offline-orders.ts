import { readFile } from "node:fs/promises";
import path from "node:path";
import type { PaidOrder } from "./admin-order-stats";

export async function getOfflineOrders() {
  const file = path.join(process.cwd(), "data", "offline-orders.json");
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const orders: unknown = JSON.parse(text);
  if (!Array.isArray(orders)) throw new Error("线下订单格式错误");
  const ids = new Set<string>();
  return orders.map((order): PaidOrder & { bundle_key: string | null } => {
    if (typeof order?.out_trade_no !== "string" || !/^OFF-[0-9A-Z-]+$/.test(order.out_trade_no)
        || ids.has(order.out_trade_no) || !Number.isSafeInteger(order.amount_total)
        || order.amount_total <= 0 || !Number.isFinite(Date.parse(order.paid_at))) {
      throw new Error("线下订单记录无效或重复");
    }
    ids.add(order.out_trade_no);
    return {
      out_trade_no: order.out_trade_no,
      amount_total: order.amount_total,
      paid_at: order.paid_at,
      bundle_key: typeof order.bundle_key === "string" ? order.bundle_key : null,
      user_id: ""
    };
  });
}

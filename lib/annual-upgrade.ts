import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { membershipPlan } from "@/lib/wechat-pay";

export type AnnualQuote = {
  amountTotal: number;
  discount: number;
  today: string;
  purchaseDay: string | null;
  deadline: string | null;
  expiresAt: string | null;
  error?: string;
};

export async function annualQuote(userId: string, order?: { number: string; email?: string | null }): Promise<AnnualQuote> {
  const plan = membershipPlan("annual")!;
  const { data, error } = await getSupabaseAdmin().rpc("annual_upgrade", {
    p_user: userId, p_price: plan.amountTotal,
    p_order: order?.number ?? null, p_email: order?.email ?? null, p_description: plan.description
  });
  if (error || !data) throw new Error("年卡价格暂时无法核验，请稍后重试。");
  return data;
}

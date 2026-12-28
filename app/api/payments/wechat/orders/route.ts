import { annualQuote } from "@/lib/annual-upgrade";
import crypto from "crypto";
import { NextResponse } from "next/server";
import { applyAuthCookies, getServerSession } from "@/lib/server-auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createNativeOrder, membershipPlan, wechatPayConfigured } from "@/lib/wechat-pay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) return NextResponse.json({ error: "请先登录后购买会员。" }, { status: 401 });
  if (!wechatPayConfigured()) {
    return NextResponse.json({ error: "微信支付尚未完成商户配置，请联系管理员。" }, { status: 503 });
  }

  const body = await request.json().catch(() => ({}));
  const plan = membershipPlan(body?.planCode);
  if (!plan) return NextResponse.json({ error: "目前仅开放资料库年卡购买。" }, { status: 400 });
  const outTradeNo = `XX${Date.now()}${crypto.randomBytes(5).toString("hex").toUpperCase()}`.slice(0, 32);
  const admin = getSupabaseAdmin();
  const description = plan.description;
  const quote = await annualQuote(session.user.id, { number: outTradeNo, email: session.user.email })
    .catch(() => null);
  if (!quote) return NextResponse.json({ error: "年卡价格暂时无法核验，请稍后重试。" }, { status: 503 });
  if (quote.error) return NextResponse.json({ error: quote.error }, { status: 409 });
  const { amountTotal, expiresAt } = quote;
  const timeExpire = expiresAt ? new Date(expiresAt).toISOString().replace(/\.\d{3}Z$/, "+00:00") : undefined;
  try {
    const codeUrl = await createNativeOrder({ outTradeNo, description, amountTotal, timeExpire });
    const response = NextResponse.json({ outTradeNo, codeUrl, amountTotal, discount: quote.discount, expiresIn: expiresAt ? Math.floor((Date.parse(expiresAt) - Date.now()) / 1000) : 7200 });
    if (session.refreshedTokens) applyAuthCookies(response, session.refreshedTokens);
    return response;
  } catch (error) {
    if (!quote.discount) await admin.from("membership_orders").update({ status: "failed", updated_at: new Date().toISOString() }).eq("out_trade_no", outTradeNo);
    return NextResponse.json({ error: error instanceof Error ? error.message : "微信支付下单失败。" }, { status: 502 });
  }
}

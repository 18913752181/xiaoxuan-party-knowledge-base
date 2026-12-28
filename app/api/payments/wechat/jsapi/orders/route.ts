import { annualQuote } from "@/lib/annual-upgrade";
import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { applyAuthCookies, getServerSession } from "@/lib/server-auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import {
  createJsapiOrder,
  membershipPlan,
  signJsapiPayParams,
  wechatJsapiConfigured
} from "@/lib/wechat-pay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * JSAPI（公众号）支付下单：微信内置浏览器一键唤起收银台。
 * 依赖 wx_openid Cookie（由 /api/payments/wechat/oauth 授权流程写入）。
 */
export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) return NextResponse.json({ error: "请先登录后购买会员。" }, { status: 401 });
  if (!wechatJsapiConfigured()) {
    return NextResponse.json({ error: "微信内支付尚未完成商户配置。" }, { status: 503 });
  }

  const openid = cookies().get("wx_openid")?.value || "";
  if (!openid) {
    // 前端收到 needOAuth 后跳转 /api/payments/wechat/oauth 完成静默授权
    return NextResponse.json({ needOAuth: true, error: "需要先完成微信授权。" }, { status: 401 });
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
    const prepayId = await createJsapiOrder({ outTradeNo, description, amountTotal, timeExpire, openid });
    const response = NextResponse.json({
      outTradeNo,
      amountTotal,
      discount: quote.discount, expiresIn: expiresAt ? Math.floor((Date.parse(expiresAt) - Date.now()) / 1000) : 7200,
      payParams: signJsapiPayParams(prepayId)
    });
    if (session.refreshedTokens) applyAuthCookies(response, session.refreshedTokens);
    return response;
  } catch (error) {
    if (!quote.discount) await admin.from("membership_orders").update({ status: "failed", updated_at: new Date().toISOString() }).eq("out_trade_no", outTradeNo);
    return NextResponse.json({ error: error instanceof Error ? error.message : "微信支付下单失败。" }, { status: 502 });
  }
}

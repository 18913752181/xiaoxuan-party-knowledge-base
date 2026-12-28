import { annualQuote } from "@/lib/annual-upgrade";
import { getServerSession, applyAuthCookies } from "@/lib/server-auth";
import { NextResponse } from "next/server";
import { membershipPlans, wechatJsapiConfigured, wechatPayConfigured } from "@/lib/wechat-pay";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getServerSession();
  const quote = session ? await annualQuote(session.user.id).catch(() => null) : null;
  const response = NextResponse.json({
    quote,
    configured: wechatPayConfigured(),
    jsapiConfigured: wechatJsapiConfigured(),
    plans: membershipPlans()
  }, { headers: { "Cache-Control": "private, no-store" } });
  if (session?.refreshedTokens) applyAuthCookies(response, session.refreshedTokens);
  return response;
}

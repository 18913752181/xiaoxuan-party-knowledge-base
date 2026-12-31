import crypto from "crypto";
import { NextResponse } from "next/server";
import { wechatDesktopOauthConfigured, wechatDesktopOauthUrl, wechatOauthConfigured, wechatOauthUrl } from "@/lib/wechat-pay";
import { wechatLoginReturn } from "@/lib/wechat-profile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RETURN_COOKIE = "wx_login_return";
const STATE_COOKIE = "wx_login_state";

function siteUrl() {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://xiaoxuanvip.com").replace(/\/$/, "");
}

/** 登录以本次微信授权为准，支付留存的 openid Cookie 不作为登录凭据。 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const returnTo = wechatLoginReturn(searchParams.get("return"));
  const useName = searchParams.get("name") === "1";
  const useAvatar = searchParams.get("avatar") === "1";
  const desktop = searchParams.get("desktop") === "1" && !/MicroMessenger/i.test(request.headers.get("user-agent") || "");

  if (searchParams.get("agreement") !== "1") {
    return NextResponse.redirect(
      `${siteUrl()}/login?redirect=${encodeURIComponent(returnTo)}&wxlogin=error&reason=${encodeURIComponent("请先阅读并勾选同意用户服务协议和隐私政策。")}`,
      302
    );
  }

  if (desktop ? !wechatDesktopOauthConfigured() : !wechatOauthConfigured()) {
    return NextResponse.redirect(
      `${siteUrl()}/login?redirect=${encodeURIComponent(returnTo)}&wxlogin=error&reason=${encodeURIComponent("微信登录暂未开通，请使用邮箱验证码登录。")}`,
      302
    );
  }

  const state = crypto.randomBytes(16).toString("hex");
  const scope = useName || useAvatar ? "snsapi_userinfo" : "snsapi_base";
  const response = NextResponse.redirect(desktop ? wechatDesktopOauthUrl(state) : wechatOauthUrl(state, "/api/auth/wechat/callback", scope), 302);
  const cookieOpts = { httpOnly: true, secure: true, sameSite: "lax" as const, maxAge: 600, path: "/" };
  response.cookies.set(STATE_COOKIE, state, cookieOpts);
  response.cookies.set(RETURN_COOKIE, returnTo, cookieOpts);
  response.cookies.set("wx_login_profile", `${Number(useName)}${Number(useAvatar)}`, cookieOpts);
  if (!desktop && searchParams.get("confirm") === "1") response.cookies.set("wx_login_confirm", "1", cookieOpts);
  else response.cookies.delete("wx_login_confirm");
  if (desktop) response.cookies.set("wx_login_channel", "desktop", cookieOpts);
  else response.cookies.delete("wx_login_channel");
  return response;
}

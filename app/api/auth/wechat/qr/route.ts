import crypto from "crypto";
import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { wechatDesktopOauthConfigured, wechatDesktopOauthUrl } from "@/lib/wechat-pay";
import { wechatLoginReturn } from "@/lib/wechat-profile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 生成电脑端微信扫码登录二维码，并在电脑浏览器上保存授权状态。 */
export async function GET(request: Request) {
  if (!wechatDesktopOauthConfigured()) {
    return NextResponse.json({ error: "电脑微信扫码登录尚未完成配置，请暂时使用邮箱验证码登录。" }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const returnTo = wechatLoginReturn(searchParams.get("return"));
  const useName = searchParams.get("name") === "1";
  const useAvatar = searchParams.get("avatar") === "1";
  const state = crypto.randomBytes(16).toString("hex");

  try {
    const png = await QRCode.toBuffer(wechatDesktopOauthUrl(state), {
      type: "png",
      width: 520,
      margin: 1,
      errorCorrectionLevel: "M"
    });
    const response = new NextResponse(new Uint8Array(png), {
      headers: {
        "Content-Type": "image/png",
        "Content-Length": String(png.length),
        "Cache-Control": "private, no-store"
      }
    });
    const cookieOpts = { httpOnly: true, secure: true, sameSite: "lax" as const, maxAge: 600, path: "/" };
    response.cookies.set("wx_login_state", state, cookieOpts);
    response.cookies.set("wx_login_return", returnTo, cookieOpts);
    response.cookies.set("wx_login_profile", `${Number(useName)}${Number(useAvatar)}`, cookieOpts);
    response.cookies.set("wx_login_channel", "desktop", cookieOpts);
    return response;
  } catch {
    return NextResponse.json({ error: "二维码生成失败，请刷新后重试。" }, { status: 500 });
  }
}

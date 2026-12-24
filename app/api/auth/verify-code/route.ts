import { NextResponse } from "next/server";
import { applyAuthCookies, authFetch, authIsConfigured, recordLoginEvent } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  if (body.agreementAccepted !== true) {
    return NextResponse.json({ error: "请先阅读并同意用户服务协议和隐私政策。" }, { status: 400 });
  }
  if (!authIsConfigured()) {
    return NextResponse.json({ error: "登录服务暂未配置。" }, { status: 503 });
  }

  const email = String(body.email || "").trim().toLowerCase();
  const token = String(body.token || "").trim();
  if (!email || !/^\d{6}$/.test(token)) {
    return NextResponse.json({ error: "请输入邮箱和6位验证码。" }, { status: 400 });
  }

  const authResponse = await authFetch("/verify", {
    method: "POST",
    body: JSON.stringify({ email, token, type: "email" })
  });

  if (!authResponse.ok) {
    const error = await authResponse.json().catch(() => ({}));
    return NextResponse.json(
      { error: error.msg || error.message || "验证码错误或已失效。" },
      { status: authResponse.status }
    );
  }

  const tokens = await authResponse.json();
  if (tokens.user?.id && tokens.access_token) {
    await recordLoginEvent(tokens.access_token, tokens.user.id);
  }
  const response = NextResponse.json({
    ok: true,
    user: { id: tokens.user?.id, email: tokens.user?.email }
  });
  applyAuthCookies(response, tokens);
  return response;
}


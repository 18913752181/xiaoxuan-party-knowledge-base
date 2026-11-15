import "server-only";

import { authFetch } from "@/lib/server-auth";
import { getMembership } from "@/lib/membership";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { exchangeMiniProgramCode } from "@/lib/work-cat/task-identity";

export type MiniProgramAdminResult =
  | { ok: true; userId: string; miniprogramOpenid: string }
  | { ok: false; status: number; error: string; needsBinding?: boolean };

function codeFrom(request: Request) {
  return (request.headers.get("x-wx-code") || "").trim();
}

export async function requireMiniProgramAdmin(request: Request): Promise<MiniProgramAdminResult> {
  let identity;
  try {
    const code = codeFrom(request);
    if (!code) return { ok: false, status: 401, error: "微信登录已失效，请重试。" };
    identity = await exchangeMiniProgramCode(code);
  } catch {
    return { ok: false, status: 401, error: "微信身份校验失败，请重试。" };
  }

  try {
    const admin = getSupabaseAdmin();
    const { data: binding, error: bindingError } = await admin
      .from("miniprogram_admin_bindings")
      .select("user_id")
      .eq("miniprogram_openid", identity.miniprogramOpenid)
      .maybeSingle();
    if (bindingError) throw bindingError;
    if (!binding?.user_id) {
      return { ok: false, status: 403, error: "请先用管理员邮箱完成一次身份绑定。", needsBinding: true };
    }
    const profile = await getMembership(String(binding.user_id));
    if (!profile.is_admin) return { ok: false, status: 403, error: "当前账号没有基地管理权限。" };
    return { ok: true, userId: String(binding.user_id), miniprogramOpenid: identity.miniprogramOpenid };
  } catch (error) {
    console.error("[mini-admin] authorization failed", error);
    return { ok: false, status: 503, error: "暂时无法验证管理员权限，请稍后重试。" };
  }
}

export async function bindMiniProgramAdmin(request: Request, emailInput: unknown, tokenInput: unknown) {
  const code = codeFrom(request);
  const email = typeof emailInput === "string" ? emailInput.trim().toLowerCase() : "";
  const token = typeof tokenInput === "string" ? tokenInput.trim() : "";
  if (!code || !email || !/^\d{6}$/.test(token)) {
    return { ok: false as const, status: 400, error: "请填写管理员邮箱和 6 位邮箱验证码。" };
  }

  let identity;
  try {
    identity = await exchangeMiniProgramCode(code);
  } catch {
    return { ok: false as const, status: 401, error: "微信身份校验失败，请重试。" };
  }

  let authResponse: Response;
  try {
    authResponse = await authFetch("/verify", {
      method: "POST",
      body: JSON.stringify({ email, token, type: "email" })
    });
  } catch {
    return { ok: false as const, status: 503, error: "登录服务暂时不可用，请稍后重试。" };
  }
  const authPayload = await authResponse.json().catch(() => ({})) as {
    user?: { id?: string; email?: string };
    access_token?: string;
    msg?: string;
    message?: string;
  };
  if (!authResponse.ok || !authPayload.user?.id || !authPayload.access_token) {
    return { ok: false as const, status: authResponse.status || 401, error: authPayload.msg || authPayload.message || "验证码错误或已失效。" };
  }

  try {
    const profile = await getMembership(authPayload.user.id, authPayload.access_token);
    if (!profile.is_admin) return { ok: false as const, status: 403, error: "这个邮箱账号没有管理员权限，不能绑定管理入口。" };

    const admin = getSupabaseAdmin();
    const { data: existing, error: existingError } = await admin
      .from("miniprogram_admin_bindings")
      .select("user_id")
      .eq("miniprogram_openid", identity.miniprogramOpenid)
      .maybeSingle();
    if (existingError) throw existingError;
    if (existing?.user_id && existing.user_id !== authPayload.user.id) {
      return { ok: false as const, status: 409, error: "当前微信已绑定其他管理员账号，请联系管理员处理。" };
    }
    const { error } = await admin.from("miniprogram_admin_bindings").upsert({
      user_id: authPayload.user.id,
      miniprogram_openid: identity.miniprogramOpenid,
      updated_at: new Date().toISOString()
    }, { onConflict: "user_id" });
    if (error) throw error;
    return { ok: true as const };
  } catch (error) {
    console.error("[mini-admin] identity binding failed", error);
    return { ok: false as const, status: 503, error: "管理员绑定未完成，请稍后重试。" };
  }
}

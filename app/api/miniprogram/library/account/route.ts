import { authFetch } from "@/lib/server-auth";
import { membershipIsActive } from "@/lib/membership";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { exchangeMiniProgramCode } from "@/lib/work-cat/task-identity";
import { resolveMiniLibraryIdentity } from "@/lib/miniprogram-library-auth";
import type { MiniProgramIdentity } from "@/lib/work-cat/task-identity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "Cache-Control": "private, no-store, max-age=0" }
});

function requestCode(request: Request) {
  return (request.headers.get("x-wx-code") || "").trim();
}

async function miniIdentity(request: Request) {
  const code = requestCode(request);
  if (!code) throw new Error("微信登录已失效，请重试。");
  return exchangeMiniProgramCode(code);
}

export async function GET(request: Request) {
  const auth = await resolveMiniLibraryIdentity(request);
  if (!auth.ok) {
    if (auth.needsBinding) return json({ bound: false, needsBinding: true });
    return json({ error: auth.error }, auth.status);
  }

  try {
    const profileResult = await getSupabaseAdmin().from("profiles")
      .select("email,nickname,member_status,member_expires_at,is_admin")
      .eq("id", auth.identity.userId).maybeSingle();
    if (profileResult.error) throw profileResult.error;
    return json({
      bound: true,
      account: {
        email: profileResult.data?.email || "",
        nickname: profileResult.data?.nickname || "小宣用户",
        memberActive: membershipIsActive(profileResult.data?.member_status, profileResult.data?.member_expires_at),
        memberExpiresAt: profileResult.data?.member_expires_at || null,
        isAdmin: Boolean(profileResult.data?.is_admin)
      }
    });
  } catch (error) {
    console.error("[mini-library] account read failed", error);
    return json({ error: "账号信息暂时无法读取，请稍后重试。" }, 503);
  }
}

export async function POST(request: Request) {
  let identity: MiniProgramIdentity;
  try {
    identity = await miniIdentity(request);
  } catch {
    return json({ error: "微信身份校验失败，请重试。" }, 401);
  }

  if (!rateLimit(`mini-library-bind:${identity.miniprogramOpenid}`, 5, 10 * 60 * 1000) ||
      !rateLimit(`mini-library-bind-ip:${clientIp(request)}`, 20, 10 * 60 * 1000)) {
    return json({ error: "绑定尝试太频繁，请稍后再试。" }, 429);
  }

  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!email || !/^\d{6}$/.test(token)) return json({ error: "请填写邮箱和 6 位验证码。" }, 400);

  let authResponse: Response;
  try {
    authResponse = await authFetch("/verify", {
      method: "POST",
      body: JSON.stringify({ email, token, type: "email" })
    });
  } catch {
    return json({ error: "登录服务暂时不可用，请稍后重试。" }, 503);
  }
  const tokens = await authResponse.json().catch(() => ({})) as {
    user?: { id?: string };
    access_token?: string;
  };
  if (!authResponse.ok || !tokens.user?.id || !tokens.access_token) {
    return json({ error: "验证码错误或已失效，请重新获取。" }, authResponse.status || 401);
  }

  const userId = tokens.user.id;
  const admin = getSupabaseAdmin();
  try {
    // Do not allow an identity already associated through Dimmo to be silently
    // rebound to a different website account.
    const { data: taskBinding, error: taskError } = await admin
      .from("wechat_task_identity_bindings")
      .select("official_openid")
      .eq("miniprogram_openid", identity.miniprogramOpenid)
      .maybeSingle();
    if (taskError) throw taskError;
    if (taskBinding?.official_openid) {
      const { data: taskProfile, error: taskProfileError } = await admin
        .from("profiles").select("id").eq("wechat_openid", taskBinding.official_openid).maybeSingle();
      if (taskProfileError) throw taskProfileError;
      if (taskProfile?.id && taskProfile.id !== userId) {
        return json({ error: "该微信已关联其他网站账号，请先确认账号后再操作。" }, 409);
      }
    }

    const { data: existingMini, error: existingMiniError } = await admin
      .from("miniprogram_library_bindings")
      .select("user_id")
      .eq("miniprogram_openid", identity.miniprogramOpenid)
      .maybeSingle();
    if (existingMiniError) throw existingMiniError;
    if (existingMini?.user_id && existingMini.user_id !== userId) {
      return json({ error: "当前微信已绑定另一个网站账号。" }, 409);
    }

    const { data: existingUser, error: existingUserError } = await admin
      .from("miniprogram_library_bindings")
      .select("miniprogram_openid")
      .eq("user_id", userId)
      .maybeSingle();
    if (existingUserError) throw existingUserError;
    if (existingUser?.miniprogram_openid && existingUser.miniprogram_openid !== identity.miniprogramOpenid) {
      return json({ error: "该网站账号已绑定另一个微信小程序账号。" }, 409);
    }

    const { error: saveError } = await admin.from("miniprogram_library_bindings").insert({
      user_id: userId,
      miniprogram_openid: identity.miniprogramOpenid,
      unionid: identity.unionid,
      updated_at: new Date().toISOString()
    });
    if (saveError && !(existingMini?.user_id === userId && saveError.code === "23505")) throw saveError;

    const { data: profile, error: profileError } = await admin.from("profiles")
      .select("email,nickname,member_status,member_expires_at,is_admin")
      .eq("id", userId).maybeSingle();
    if (profileError) throw profileError;
    return json({
      ok: true,
      bound: true,
      account: {
        email: profile?.email || email,
        nickname: profile?.nickname || "小宣用户",
        memberActive: membershipIsActive(profile?.member_status, profile?.member_expires_at),
        memberExpiresAt: profile?.member_expires_at || null,
        isAdmin: Boolean(profile?.is_admin)
      }
    });
  } catch (error) {
    console.error("[mini-library] account binding failed", error);
    return json({ error: "账号绑定暂时失败，请稍后重试。" }, 503);
  }
}

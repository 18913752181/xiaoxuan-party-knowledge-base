import "server-only";

import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { exchangeMiniProgramCode } from "@/lib/work-cat/task-identity";

export type MiniLibraryIdentity = {
  miniprogramOpenid: string;
  unionid: string | null;
  userId: string;
};

export type MiniLibraryAuthResult =
  | { ok: true; identity: MiniLibraryIdentity }
  | { ok: false; status: number; error: string; needsBinding?: boolean };

/**
 * Resolve a Mini Program visitor to the same Supabase user used by the website.
 * Existing Dimmo bindings are honored; other users explicitly bind by email OTP.
 */
export async function resolveMiniLibraryIdentity(request: Request): Promise<MiniLibraryAuthResult> {
  const code = (request.headers.get("x-wx-code") || "").trim();
  if (!code) return { ok: false, status: 401, error: "微信登录已失效，请重试。" };

  let miniIdentity;
  try {
    miniIdentity = await exchangeMiniProgramCode(code);
  } catch {
    return { ok: false, status: 401, error: "微信身份校验失败，请重试。" };
  }

  try {
    const admin = getSupabaseAdmin();
    const { data: direct, error: directError } = await admin
      .from("miniprogram_library_bindings")
      .select("user_id")
      .eq("miniprogram_openid", miniIdentity.miniprogramOpenid)
      .maybeSingle();
    if (directError) throw directError;
    if (direct?.user_id) {
      return {
        ok: true,
        identity: { ...miniIdentity, userId: String(direct.user_id) }
      };
    }

    // A previous member may already have linked this mini-program identity to
    // their service-account OpenID for Dimmo. Reuse that verified relationship.
    const { data: taskBinding, error: taskBindingError } = await admin
      .from("wechat_task_identity_bindings")
      .select("official_openid")
      .eq("miniprogram_openid", miniIdentity.miniprogramOpenid)
      .maybeSingle();
    if (taskBindingError) throw taskBindingError;
    if (taskBinding?.official_openid) {
      const { data: profile, error: profileError } = await admin
        .from("profiles")
        .select("id")
        .eq("wechat_openid", taskBinding.official_openid)
        .maybeSingle();
      if (profileError) throw profileError;
      if (profile?.id) {
        return {
          ok: true,
          identity: { ...miniIdentity, userId: String(profile.id) }
        };
      }
    }

    return { ok: false, status: 401, error: "请先绑定网站账号。", needsBinding: true };
  } catch (error) {
    console.error("[mini-library] identity lookup failed", error);
    return { ok: false, status: 503, error: "账号信息暂时无法读取，请稍后重试。" };
  }
}

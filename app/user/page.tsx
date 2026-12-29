"use client";

import LoadingCat from "@/components/LoadingCat";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { listMyFavorites, type FavoriteRow } from "@/lib/favorites";
import { maskAccountEmail, WECHAT_EMAIL_SUFFIX } from "@/lib/display";
import { AVATAR_OPTIONS, isAvatarKey, ProfileAvatar, resolveAvatarKey, type AvatarKey } from "@/components/ProfileAvatar";
import { useAuth } from "@/contexts/AuthContext";

type PageState = "loading" | "guest" | "ready" | "error";

export default function UserPage() {
  const router = useRouter();
  const { refreshProfile } = useAuth();
  const [state, setState] = useState<PageState>("loading");
  const [email, setEmail] = useState("");
  const [nickname, setNickname] = useState("");
  const [userId, setUserId] = useState("");
  const [message, setMessage] = useState("");
  const [favorites, setFavorites] = useState<FavoriteRow[]>([]);
  const [memberStatus, setMemberStatus] = useState("free");
  const [memberExpiresAt, setMemberExpiresAt] = useState<string | null>(null);
  const [wechatBound, setWechatBound] = useState(false);
  const [inWechat, setInWechat] = useState(false);
  const [wechatMessage, setWechatMessage] = useState("");
  const [wechatMessageKind, setWechatMessageKind] = useState<"ok" | "error">("ok");
  const [unbinding, setUnbinding] = useState(false);
  const [avatarKey, setAvatarKey] = useState<AvatarKey | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [pendingAvatarKey, setPendingAvatarKey] = useState<AvatarKey | null>(null);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [avatarMessage, setAvatarMessage] = useState("");
  const [avatarMessageKind, setAvatarMessageKind] = useState<"ok" | "error">("ok");

  const today = new Date().toISOString().slice(0, 10);
  const memberActive = memberStatus === "member" && Boolean(memberExpiresAt && memberExpiresAt >= today);
  const isWechatOnlyAccount = email.endsWith(WECHAT_EMAIL_SUFFIX);

  useEffect(() => {
    async function loadSession() {
      setInWechat(/MicroMessenger/i.test(window.navigator.userAgent));

      // 绑定微信回调带回来的结果提示
      const params = new URLSearchParams(window.location.search);
      if (params.get("wxbind") === "ok") {
        setWechatMessageKind("ok");
        setWechatMessage("微信绑定成功，之后可在微信内一键登录本账号。");
      } else if (params.get("wxbind") === "error") {
        setWechatMessageKind("error");
        setWechatMessage(params.get("reason") || "微信绑定失败，请重试。");
      }

      const response = await fetch("/api/auth/session", { cache: "no-store" });
      if (!response.ok) {
        setState("guest");
        return;
      }

      const data = await response.json();
      if (!data.user) {
        setState("guest");
        return;
      }

      setEmail(data.user.email || "匿名用户");
      setUserId(data.user.id);
      setState("ready");

      // 读取会员状态用于展示会员标识（失败不影响页面其他内容）
      fetch("/api/auth/profile", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((profileData) => {
          if (profileData?.profile) {
            setMemberStatus(profileData.profile.member_status || "free");
            setMemberExpiresAt(profileData.profile.member_expires_at || null);
            setWechatBound(Boolean(profileData.profile.wechat_bound));
            setNickname(profileData.profile.nickname || "");
            const importedAvatar = profileData.profile.avatar_url || null;
            const resolvedAvatarKey = importedAvatar ? null : resolveAvatarKey(data.user.id, profileData.profile.avatar_key);
            setAvatarUrl(importedAvatar);
            setAvatarKey(resolvedAvatarKey);
            setPendingAvatarKey(resolvedAvatarKey);
          }
        })
        .catch(() => undefined);

      const favoriteResult = await listMyFavorites();
      if (favoriteResult.error && favoriteResult.error !== "登录后可收藏") {
        setMessage(`收藏读取失败：${favoriteResult.error}`);
      } else {
        setFavorites(favoriteResult.rows);
      }
    }

    loadSession();
  }, []);

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    setEmail("");
    setNickname("");
    setAvatarUrl(null);
    setUserId("");
    setFavorites([]);
    setState("guest");
    // 退出登录后回“我的”页，不停留在账号设置页
    router.push("/me");
    router.refresh();
  }

  async function unbindWechat() {
    setWechatMessage("");
    setUnbinding(true);
    const response = await fetch("/api/auth/wechat/unbind", { method: "POST" });
    setUnbinding(false);

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setWechatMessageKind("error");
      setWechatMessage(data.error || "解绑失败，请稍后重试。");
      return;
    }
    setWechatBound(false);
    setWechatMessageKind("ok");
    setWechatMessage("已解绑微信。");
  }

  function chooseAvatar(nextKey: AvatarKey) {
    if (savingAvatar) return;
    setPendingAvatarKey(nextKey);
    setAvatarMessage("");
  }

  async function saveAvatar() {
    if (!userId || !pendingAvatarKey || pendingAvatarKey === avatarKey || savingAvatar) return;
    const nextAvatarKey = pendingAvatarKey;
    setSavingAvatar(true);
    setAvatarMessage("");

    try {
      const response = await fetch("/api/auth/avatar", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatar_key: nextAvatarKey })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !isAvatarKey(data.avatar_key)) {
        throw new Error(data.error || "头像保存失败，请稍后重试。");
      }

      // 保存后立即从服务器重新读取，避免只更新了页面预览却没有真正写入数据库。
      const verifyResponse = await fetch("/api/auth/profile", { cache: "no-store" });
      const verifyData = await verifyResponse.json().catch(() => ({}));
      if (!verifyResponse.ok || verifyData?.profile?.avatar_key !== data.avatar_key) {
        throw new Error("头像尚未成功保存，请刷新页面后重试。");
      }

      setAvatarKey(data.avatar_key);
      setAvatarUrl(null);
      setPendingAvatarKey(data.avatar_key);
      await refreshProfile();
      window.dispatchEvent(new CustomEvent("profile-avatar-updated"));
      setAvatarMessageKind("ok");
      setAvatarMessage("头像已保存。");
    } catch (error) {
      setAvatarMessageKind("error");
      setAvatarMessage(error instanceof Error ? error.message : "头像保存失败，请稍后重试。");
    } finally {
      setSavingAvatar(false);
    }
  }

  return (
    <section className="mx-auto max-w-4xl px-5 py-14 lg:px-8">
      <div className="rounded-2xl border border-brand-line bg-white p-8 shadow-soft">
        <p className="text-sm font-medium tracking-[0.18em] text-[#9a4650]">个人页</p>
        <h1 className="mt-3 text-3xl font-semibold text-brand-ink">当前登录状态</h1>

        {state === "loading" ? (
          <div className="mt-6"><LoadingCat message="正在读取账号信息…" /></div>
        ) : null}

        {state === "guest" ? (
          <div className="mt-6 rounded-xl border border-brand-line bg-brand-gray px-5 py-4">
            <p className="font-medium text-brand-ink">请先登录</p>
            <p className="mt-2 text-sm leading-7 text-neutral-600">
              登录后这里会显示当前 session 和我的收藏列表。
            </p>
            <Link
              href="/login"
              className="mt-5 inline-flex rounded-full bg-[#9a4650] px-5 py-2 text-sm font-medium text-white transition hover:bg-[#7d3540]"
            >
              去登录
            </Link>
          </div>
        ) : null}

        {state === "ready" ? (
          <>
            <div className="mt-6 rounded-xl border border-[#cfe4d5] bg-[#f1f8f3] px-5 py-4">
              <div className="flex flex-wrap gap-5">
                <ProfileAvatar userId={userId} avatarKey={pendingAvatarKey || avatarKey} avatarUrl={avatarUrl} size={76} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-neutral-600">当前用户</p>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <p className="break-all text-xl font-semibold text-brand-ink">{isWechatOnlyAccount && nickname ? nickname : maskAccountEmail(email)}</p>
                    {memberActive ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#c79b52]/15 px-3 py-1 text-xs font-semibold text-[#8a6b50] ring-1 ring-[#c79b52]/40">
                    ★ 会员
                    <span className="font-normal">有效期至 {memberExpiresAt}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-2 rounded-full bg-neutral-100 px-3 py-1 text-xs text-neutral-500 ring-1 ring-neutral-200">
                    免费用户
                    <Link href="/membership/payment" className="font-medium text-[#9a4650] hover:underline">
                      开通会员
                    </Link>
                  </span>
                )}
                  </div>
                  <p className="mt-2 break-all text-xs text-neutral-500">User ID：{userId}</p>
                </div>
              </div>
              <div className="mt-5 border-t border-[#cfe4d5] pt-4">
                <p className="text-sm font-medium text-brand-ink">选择头像</p>
                <p className="mt-1 text-xs text-neutral-500">选择头像后，点击“保存”即可生效。</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {AVATAR_OPTIONS.map((avatar) => {
                    const selected = avatar.key === pendingAvatarKey;
                    return (
                      <button
                        key={avatar.key}
                        type="button"
                        onClick={() => chooseAvatar(avatar.key)}
                        disabled={savingAvatar}
                        aria-label={`选择${avatar.name}头像`}
                        aria-pressed={selected}
                        className={`rounded-2xl p-1 transition disabled:cursor-not-allowed disabled:opacity-60 ${selected ? "bg-brand-ink ring-2 ring-brand-ink ring-offset-2" : "hover:bg-white"}`}
                      >
                        <ProfileAvatar userId={userId} avatarKey={avatar.key} size={42} />
                      </button>
                    );
                  })}
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={saveAvatar}
                    disabled={!pendingAvatarKey || pendingAvatarKey === avatarKey || savingAvatar}
                    className="rounded-full bg-brand-ink px-5 py-2 text-sm font-medium text-white transition hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    {savingAvatar ? "正在保存..." : "保存"}
                  </button>
                  {pendingAvatarKey && pendingAvatarKey !== avatarKey ? (
                    <span className="text-xs text-neutral-500">已选择新头像，点击保存后生效</span>
                  ) : null}
                  {avatarMessage ? (
                    <span className={`text-xs ${avatarMessageKind === "ok" ? "text-brand-sageDark" : "text-[#9a5245]"}`}>
                      {avatarMessage}
                    </span>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                onClick={signOut}
                className="mt-5 rounded-full border border-brand-line bg-white px-5 py-2 text-sm text-neutral-600 transition hover:text-[#8d2f32]"
              >
                退出登录
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-brand-line bg-brand-gray px-5 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#07c160]/10 text-[#0a8a48] ring-1 ring-[#07c160]/25">
                    <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4" aria-hidden="true">
                      <path d="M9.5 4C5.36 4 2 6.91 2 10.5c0 2.02 1.15 3.83 2.93 5.02l-.73 2.56 2.9-1.52c.42.1.86.17 1.32.2-.12-.45-.19-.92-.19-1.42 0-3.26 3.13-5.9 7-5.9.24 0 .48.01.71.03C15.32 6.42 12.72 4 9.5 4zM7.3 8.35a.85.85 0 1 1 0 1.7.85.85 0 0 1 0-1.7zm4.4 0a.85.85 0 1 1 0 1.7.85.85 0 0 1 0-1.7zM15.5 11c-3.31 0-6 2.24-6 5s2.69 5 6 5c.62 0 1.22-.08 1.78-.23l2.47 1.3-.62-2.18A4.72 4.72 0 0 0 22 16c0-2.76-3.19-5-6.5-5zm-2.2 2.55a.75.75 0 1 1 0 1.5.75.75 0 0 1 0-1.5zm4.4 0a.75.75 0 1 1 0 1.5.75.75 0 0 1 0-1.5z" />
                    </svg>
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-brand-ink">微信登录</p>
                      {isWechatOnlyAccount || wechatBound ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#07c160]/10 px-2 py-0.5 text-[11px] font-medium text-[#0a8a48]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#07c160]" />
                          已绑定
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-neutral-200/60 px-2 py-0.5 text-[11px] text-neutral-500">
                          <span className="h-1.5 w-1.5 rounded-full bg-neutral-400" />
                          未绑定
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm leading-6 text-neutral-600">
                      {isWechatOnlyAccount
                        ? "当前账号由微信一键登录创建，微信即本账号的登录方式。"
                        : wechatBound
                          ? "已绑定微信，可在微信内一键登录本账号。"
                          : "绑定微信后，可在微信内一键登录本账号，会员与收藏保持不变。"}
                    </p>
                  </div>
                </div>
                {isWechatOnlyAccount ? (
                  <span className="inline-flex items-center rounded-full bg-[#07c160]/10 px-3 py-1 text-xs font-medium text-[#0a8a48] ring-1 ring-[#07c160]/30">
                    微信账号
                  </span>
                ) : wechatBound ? (
                  <button
                    type="button"
                    onClick={unbindWechat}
                    disabled={unbinding}
                    className="shrink-0 rounded-full border border-brand-line bg-white px-4 py-2 text-sm text-neutral-600 transition hover:text-[#8d2f32] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {unbinding ? "正在解绑..." : "解绑微信"}
                  </button>
                ) : inWechat ? (
                  <a
                    href="/api/auth/wechat/bind"
                    className="shrink-0 rounded-full bg-[#07c160] px-4 py-2 text-sm font-medium text-white shadow-[0_6px_14px_rgba(7,193,96,0.25)] transition hover:bg-[#06ad56] active:scale-[0.98]"
                  >
                    绑定微信
                  </a>
                ) : (
                  <span className="shrink-0 text-xs leading-6 text-neutral-400">在微信中打开本站可绑定</span>
                )}
              </div>
              {wechatMessage ? (
                <p
                  className={`mt-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                    wechatMessageKind === "ok"
                      ? "border-[#cfe4d5] bg-[#f1f8f3] text-brand-sageDark"
                      : "border-[#ead5d0] bg-[#fff5f2] text-[#9a5245]"
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${
                      wechatMessageKind === "ok" ? "bg-[#07c160]" : "bg-[#c0604f]"
                    }`}
                  >
                    {wechatMessageKind === "ok" ? "✓" : "!"}
                  </span>
                  {wechatMessage}
                </p>
              ) : null}
            </div>

            <section className="mt-8">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-2xl font-semibold text-brand-ink">我的收藏</h2>
                <span className="text-sm text-neutral-500">{favorites.length} 篇</span>
              </div>

              {message ? (
                <div className="mb-4 rounded-xl border border-[#ead5d0] bg-[#fff5f2] px-4 py-3 text-sm text-[#9a5245]">
                  {message}
                </div>
              ) : null}

              {favorites.length ? (
                <div className="grid gap-3">
                  {favorites.map((favorite) => (
                    <Link
                      key={favorite.id}
                      href={`/materials/${favorite.article_slug}`}
                      className="rounded-xl border border-brand-line bg-brand-gray px-4 py-3 transition hover:border-[#d8cfc1]"
                    >
                      <span className="block font-medium text-brand-ink">{favorite.title}</span>
                      <span className="mt-1 block text-sm text-neutral-500">
                        {favorite.category} / {new Date(favorite.created_at).toLocaleString()}
                      </span>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-brand-line bg-brand-gray px-5 py-6 text-sm text-neutral-600">
                  暂无收藏。可以去资料库收藏常用资料。
                </div>
              )}
            </section>
          </>
        ) : null}

        {state === "error" ? (
          <div className="mt-6 rounded-xl border border-[#ead5d0] bg-[#fff5f2] px-5 py-4 text-sm text-[#9a5245]">
            {message}
          </div>
        ) : null}
      </div>
    </section>
  );
}

"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import DesktopWechatLogin from "./DesktopWechatLogin";
import { useAuth } from "@/contexts/AuthContext";
import { maskAccountEmail } from "@/lib/display";

function safeRedirectPath(value: string | null) {
  if (!value) return "";
  return value.startsWith("/") && !value.startsWith("//") ? value : "";
}

// 跳转微信授权前的全屏缓冲页：白底 + 卡通小人跑步动画，避免“点了没反应”的错觉。
function WechatRedirectOverlay() {
  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-white" role="status" aria-live="polite">
      <style>{`
        @keyframes xx-run-swing { 0%, 100% { transform: rotate(36deg); } 50% { transform: rotate(-36deg); } }
        @keyframes xx-run-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-5px); } }
        @keyframes xx-run-shadow { 0%, 100% { transform: scaleX(1); opacity: 0.14; } 50% { transform: scaleX(0.82); opacity: 0.08; } }
        @keyframes xx-run-dots { 0% { opacity: 0.2; } 50% { opacity: 1; } 100% { opacity: 0.2; } }
      `}</style>
      <svg viewBox="0 0 120 120" className="h-32 w-32" aria-hidden="true">
        <ellipse cx="60" cy="106" rx="26" ry="5" fill="#07c160" style={{ transformOrigin: "60px 106px", animation: "xx-run-shadow 0.5s ease-in-out infinite" }} />
        <g style={{ animation: "xx-run-bob 0.5s ease-in-out infinite" }}>
          <g style={{ transformOrigin: "60px 74px", animation: "xx-run-swing 0.5s ease-in-out infinite" }}>
            <rect x="56" y="72" width="8" height="28" rx="4" fill="#0a8f4c" />
          </g>
          <g style={{ transformOrigin: "60px 74px", animation: "xx-run-swing 0.5s ease-in-out infinite reverse" }}>
            <rect x="56" y="72" width="8" height="28" rx="4" fill="#07c160" />
          </g>
          <rect x="46" y="48" width="28" height="30" rx="13" fill="#07c160" />
          <g style={{ transformOrigin: "60px 56px", animation: "xx-run-swing 0.5s ease-in-out infinite reverse" }}>
            <rect x="41" y="52" width="7" height="20" rx="3.5" fill="#0a8f4c" />
          </g>
          <g style={{ transformOrigin: "60px 56px", animation: "xx-run-swing 0.5s ease-in-out infinite" }}>
            <rect x="72" y="52" width="7" height="20" rx="3.5" fill="#07c160" />
          </g>
          <circle cx="60" cy="32" r="15" fill="#ffe0c2" />
          <path d="M45 30a15 15 0 0 1 30 0z" fill="#07c160" />
          <circle cx="54" cy="31" r="1.8" fill="#3b2f2f" />
          <circle cx="66" cy="31" r="1.8" fill="#3b2f2f" />
          <path d="M55 37q5 4 10 0" stroke="#3b2f2f" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <circle cx="50" cy="35" r="2.4" fill="#ffb3a7" opacity="0.7" />
          <circle cx="70" cy="35" r="2.4" fill="#ffb3a7" opacity="0.7" />
        </g>
      </svg>
      <p className="mt-6 text-base font-medium text-brand-ink">正在前往微信授权</p>
      <p className="mt-2 text-sm text-neutral-500">
        马上就好，请稍候
        <span style={{ animation: "xx-run-dots 1.2s ease-in-out infinite" }}>…</span>
      </p>
    </div>
  );
}

function WechatMark({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M9.5 4C5.36 4 2 6.91 2 10.5c0 2.02 1.15 3.83 2.93 5.02l-.73 2.56 2.9-1.52c.42.1.86.17 1.32.2-.12-.45-.19-.92-.19-1.42 0-3.26 3.13-5.9 7-5.9.24 0 .48.01.71.03C15.32 6.42 12.72 4 9.5 4zM7.3 8.35a.85.85 0 1 1 0 1.7.85.85 0 0 1 0-1.7zm4.4 0a.85.85 0 1 1 0 1.7.85.85 0 0 1 0-1.7zM15.5 11c-3.31 0-6 2.24-6 5s2.69 5 6 5c.62 0 1.22-.08 1.78-.23l2.47 1.3-.62-2.18A4.72 4.72 0 0 0 22 16c0-2.76-3.19-5-6.5-5zm-2.2 2.55a.75.75 0 1 1 0 1.5.75.75 0 0 1 0-1.5zm4.4 0a.75.75 0 1 1 0 1.5.75.75 0 0 1 0-1.5z" />
    </svg>
  );
}

export default function LoginForm({ modal = false, redirectTo = "", onSuccess }: {
  modal?: boolean;
  redirectTo?: string;
  onSuccess?: () => void;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshProfile } = useAuth();
  const [email, setEmail] = useState("");
  const [verifiedEmail, setVerifiedEmail] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [currentUser, setCurrentUser] = useState("");
  const [environmentReady, setEnvironmentReady] = useState(false);
  const [inWechat, setInWechat] = useState(false);
  const [method, setMethod] = useState<"wechat" | "email">("wechat");
  const [wechatMode, setWechatMode] = useState<"qr" | "quick">("qr");
  const [showWechatOptions, setShowWechatOptions] = useState(false);
  const [wechatRedirecting, setWechatRedirecting] = useState(false);
  const [agreementAccepted, setAgreementAccepted] = useState(false);
  const [loading, setLoading] = useState<"send" | "verify" | "logout" | "">("");
  const [countdown, setCountdown] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const profileDialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const wechat = /MicroMessenger/i.test(window.navigator.userAgent);
    const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(window.navigator.userAgent);
    setInWechat(wechat);
    setMethod(wechat || !mobile ? "wechat" : "email");
    setWechatMode(wechat ? "quick" : "qr");
    setEnvironmentReady(true);
    if (searchParams.get("wxlogin") === "error") {
      setError(searchParams.get("reason") || "微信登录失败，请重试或使用邮箱登录。");
    }

    async function refreshSession() {
      const response = await fetch("/api/auth/session", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      const loggedInEmail = data.user?.email || "";
      setCurrentUser(loggedInEmail);
      const target = safeRedirectPath(searchParams.get("redirect"));
      if (loggedInEmail && target) {
        await refreshProfile();
        router.push(target);
        router.refresh();
      }
    }

    refreshSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅在进入登录页时执行一次
  }, []);

  useEffect(() => {
    // 从微信授权页返回时浏览器可能恢复缓存页面，需要关掉缓冲页，避免一直停在 loading。
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) setWechatRedirecting(false);
    }
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setInterval(() => {
      setCountdown((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [countdown]);

  useEffect(() => {
    if (!showWechatOptions) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = requestAnimationFrame(() => profileDialogRef.current?.querySelector<HTMLElement>("button")?.focus());

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setShowWechatOptions(false);
        return;
      }
      if (event.key !== "Tab" || !profileDialogRef.current) return;
      const controls = Array.from(profileDialogRef.current.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled]), a[href]"));
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [showWechatOptions]);

  function requireAgreement() {
    if (agreementAccepted) return true;
    setError("请先阅读并勾选同意《小宣资料库用户服务协议》和《隐私政策》。");
    return false;
  }

  function selectMethod(nextMethod: "wechat" | "email") {
    setMethod(nextMethod);
    setError("");
    setMessage("");
  }

  async function sendCode() {
    setError("");
    setMessage("");
    const normalizedEmail = email.trim().toLowerCase();
    if (!requireAgreement()) return;
    if (!normalizedEmail) {
      setError("请输入邮箱地址。");
      return;
    }

    setLoading("send");
    let response: Response;
    try {
      response = await fetch("/api/auth/send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail, agreementAccepted: true }),
        signal: AbortSignal.timeout(25000)
      });
    } catch {
      setLoading("");
      setError("发送超时，请检查网络后重试。");
      return;
    }
    setLoading("");
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      setError(result.error || "发送验证码失败。");
      return;
    }
    setVerifiedEmail(normalizedEmail);
    setVerificationCode("");
    setCountdown(60);
    setMessage("6 位验证码已发送，请查看邮箱。新邮箱验证后会自动创建账号。");
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    const normalizedEmail = email.trim().toLowerCase();
    const token = verificationCode.trim();
    if (!requireAgreement()) return;
    if (!verifiedEmail) {
      setError("请先发送邮箱验证码。");
      return;
    }
    if (normalizedEmail !== verifiedEmail) {
      setError("邮箱已修改，请重新发送验证码。");
      return;
    }
    if (!/^\d{6}$/.test(token)) {
      setError("请输入邮箱中收到的 6 位验证码。");
      return;
    }

    setLoading("verify");
    const response = await fetch("/api/auth/verify-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: verifiedEmail, token, agreementAccepted: true })
    });
    setLoading("");
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(data.error || "验证码错误或已失效。");
      return;
    }
    setCurrentUser(data.user?.email || verifiedEmail);
    await refreshProfile();
    if (onSuccess) {
      onSuccess();
    } else {
      router.push(safeRedirectPath(searchParams.get("redirect")) || "/me");
    }
    router.refresh();
  }

  async function logout() {
    setError("");
    setMessage("");
    setLoading("logout");
    const response = await fetch("/api/auth/logout", { method: "POST" });
    setLoading("");
    if (!response.ok) {
      setError("退出失败，请稍后重试。");
      return;
    }
    setCurrentUser("");
    setMessage("已退出登录。");
    // 退出登录后回“我的”页
    router.push("/me");
    router.refresh();
  }

  function startWechatLogin(useWechatProfile: boolean) {
    setError("");
    if (!requireAgreement()) {
      setShowWechatOptions(false);
      return;
    }
    const target = safeRedirectPath(redirectTo || searchParams.get("redirect")) || "/me";
    const params = new URLSearchParams({ return: target, agreement: "1" });
    if (!inWechat) params.set("desktop", "1");
    if (useWechatProfile) {
      params.set("name", "1");
      params.set("avatar", "1");
    }
    // 先展示缓冲页再跳转，跳转期间页面停留在跑步动画，而不是“点了没反应”。
    setWechatRedirecting(true);
    window.setTimeout(() => {
      window.location.href = `/api/auth/wechat?${params}`;
    }, 150);
  }

  const returnTo = safeRedirectPath(redirectTo || searchParams.get("redirect")) || "/me";

  return (
    <section className={modal ? "mx-auto w-full max-w-[430px] px-0 py-0" : "mx-auto w-full max-w-[430px] px-5 py-10 sm:py-14"}>
      {currentUser ? (
        <section className="rounded-2xl border border-brand-line bg-white p-7 text-center shadow-soft">
          <p className="text-sm font-medium text-brand-sageDark">当前已登录</p>
          <h1 className="mt-3 text-2xl font-semibold text-brand-ink">小宣资料库</h1>
          <p className="mt-4 break-all text-base font-medium text-neutral-700">{maskAccountEmail(currentUser)}</p>
          <p className="mt-3 text-sm leading-7 text-neutral-600">登录状态将自动保留，下次进入无需再次验证。</p>
          {message ? <p className="mt-4 text-sm text-brand-sageDark">{message}</p> : null}
          <button type="button" onClick={logout} disabled={Boolean(loading)} className="mt-6 h-12 w-full cursor-pointer rounded-xl border border-brand-line bg-white font-medium text-neutral-600 transition hover:text-[#8d2f32] disabled:cursor-not-allowed disabled:opacity-60">
            {loading === "logout" ? "正在退出..." : "退出登录"}
          </button>
        </section>
      ) : (
        <>
          {!modal ? <h1 className="mb-6 text-center text-2xl font-semibold text-brand-ink">小宣资料库</h1> : null}
          <form onSubmit={verifyCode} className={`rounded-2xl border border-brand-line bg-white p-6 shadow-soft sm:p-7 ${modal ? "pt-14 sm:pt-14" : ""}`}>
          <div className="grid grid-cols-2 rounded-xl bg-brand-gray p-1" aria-label="选择登录方式">
            <button type="button" aria-pressed={method === "wechat"} onClick={() => selectMethod("wechat")} className={`group flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] ${method === "wechat" ? "border-[#07c160]/20 bg-white text-[#07c160] shadow-[0_5px_14px_rgba(7,193,96,0.16),inset_0_1px_0_#fff] hover:shadow-[0_8px_18px_rgba(7,193,96,0.24),inset_0_1px_0_#fff]" : "border-transparent text-neutral-500 hover:border-[#07c160]/25 hover:bg-white hover:text-[#07c160] hover:shadow-[0_7px_16px_rgba(7,193,96,0.18),inset_0_1px_0_#fff]"}`}>
              <WechatMark className="h-4 w-4 transition-transform duration-200 group-hover:scale-110" />微信登录
            </button>
            <button type="button" aria-pressed={method === "email"} onClick={() => selectMethod("email")} className={`h-11 cursor-pointer rounded-lg border text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] ${method === "email" ? "border-[#9a4650]/20 bg-white text-[#9a4650] shadow-[0_5px_14px_rgba(154,70,80,0.16),inset_0_1px_0_#fff] hover:shadow-[0_8px_18px_rgba(154,70,80,0.24),inset_0_1px_0_#fff]" : "border-transparent text-neutral-500 hover:border-[#9a4650]/25 hover:bg-white hover:text-[#9a4650] hover:shadow-[0_7px_16px_rgba(154,70,80,0.18),inset_0_1px_0_#fff]"}`}>
              邮箱登录
            </button>
          </div>

          <div className="mt-5">
            {!environmentReady ? <p className="py-20 text-center text-sm text-neutral-500">正在准备登录方式…</p> : null}

            {environmentReady && method === "wechat" && wechatMode === "qr" ? (
              <div>
                <DesktopWechatLogin returnTo={returnTo} disabled={Boolean(loading)} agreementAccepted={agreementAccepted} onSuccess={onSuccess} />
                {inWechat ? (
                  <button type="button" onClick={() => { setWechatMode("quick"); setError(""); }} className="mx-auto mt-3 flex min-h-11 cursor-pointer items-center justify-center px-4 text-sm font-medium text-[#17633c] underline decoration-[#17633c]/30 underline-offset-4 hover:decoration-[#17633c]">
                    使用微信快捷登录
                  </button>
                ) : null}
              </div>
            ) : null}

            {environmentReady && method === "wechat" && wechatMode === "quick" ? (
              <div className="text-center">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#07c160] text-white shadow-[0_8px_20px_rgba(7,193,96,0.2)]"><WechatMark className="h-8 w-8" /></span>
                <h2 className="mt-5 text-xl font-semibold text-brand-ink">使用微信快捷登录</h2>
                <p className="mt-2 text-sm leading-6 text-neutral-500">{inWechat ? "授权后自动登录或注册小宣资料库" : "点击后前往微信官方页面，扫码即可登录"}</p>
                <button type="button" onClick={() => { setError(""); setShowWechatOptions(true); }} className="mt-7 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#07c160] font-medium text-white transition hover:bg-[#06ad56] active:scale-[0.99]">
                  <WechatMark />一键登录
                </button>
              </div>
            ) : null}

            {environmentReady && method === "email" ? (
              <div>
                <label className="block text-sm font-medium text-neutral-700">
                  邮箱
                  <div className="mt-2 flex gap-2">
                    <input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="h-12 min-w-0 flex-1 rounded-xl border border-brand-line bg-white px-4 outline-none transition focus:border-[#b77b80] focus:ring-2 focus:ring-[#b77b80]/20" placeholder="name@example.com" />
                    <button type="button" onClick={sendCode} disabled={Boolean(loading) || countdown > 0} className="shrink-0 cursor-pointer rounded-xl bg-[#9a4650] px-4 text-sm font-medium text-white transition hover:bg-[#7d3540] disabled:cursor-not-allowed disabled:opacity-60">
                      {loading === "send" ? "发送中..." : countdown > 0 ? `${countdown} 秒` : "发送验证码"}
                    </button>
                  </div>
                </label>
                <label className="mt-5 block text-sm font-medium text-neutral-700">
                  邮箱验证码
                  <input type="text" required inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={verificationCode} onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, "").slice(0, 6))} className="mt-2 h-12 w-full rounded-xl border border-brand-line bg-white px-4 outline-none transition focus:border-[#b77b80] focus:ring-2 focus:ring-[#b77b80]/20" placeholder="请输入 6 位验证码" />
                </label>
                <button type="submit" disabled={Boolean(loading)} className="mt-6 h-12 w-full cursor-pointer rounded-xl bg-[#9a4650] font-medium text-white transition hover:bg-[#7d3540] disabled:cursor-not-allowed disabled:opacity-60">
                  {loading === "verify" ? "正在验证..." : "验证并登录"}
                </button>
              </div>
            ) : null}
          </div>

          {error ? <div role="alert" className="mt-4 rounded-xl border border-[#ead5d0] bg-[#fff5f2] px-4 py-3 text-sm leading-6 text-[#9a5245]">{error}</div> : null}
          {message ? <div className="mt-4 rounded-xl border border-[#cfe4d5] bg-[#f1f8f3] px-4 py-3 text-sm leading-6 text-brand-sageDark">{message}</div> : null}

          <div className="mt-5 flex items-start gap-2.5 text-[13px] leading-6 text-neutral-600">
            <input id="login-agreement" type="checkbox" checked={agreementAccepted} onChange={(event) => { setAgreementAccepted(event.target.checked); if (event.target.checked) setError(""); }} className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[#9a4650] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9a4650]/30 focus-visible:ring-offset-2" />
            <p>
              <label htmlFor="login-agreement" className="cursor-pointer">我已阅读并同意</label>
              <Link href="/terms" target="_blank" rel="noopener noreferrer" className="mx-1 font-medium text-[#9a4650] underline decoration-[#9a4650]/35 underline-offset-4 hover:decoration-[#9a4650]">《用户服务协议》</Link>
              和
              <Link href="/privacy" target="_blank" rel="noopener noreferrer" className="ml-1 font-medium text-[#9a4650] underline decoration-[#9a4650]/35 underline-offset-4 hover:decoration-[#9a4650]">《隐私政策》</Link>
            </p>
          </div>
          </form>
        </>
      )}

      {showWechatOptions ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-neutral-950/35 p-5" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowWechatOptions(false); }}>
          <div ref={profileDialogRef} role="dialog" aria-modal="true" aria-labelledby="wechat-profile-title" className="w-full max-w-sm rounded-2xl border border-brand-line bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm text-neutral-500">小宣资料库 申请使用</p>
                <h2 id="wechat-profile-title" className="mt-2 text-xl font-semibold text-brand-ink">你的昵称、头像</h2>
              </div>
              <button type="button" aria-label="关闭昵称头像选择" onClick={() => setShowWechatOptions(false)} className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-2xl font-light text-neutral-500 transition hover:bg-brand-gray hover:text-brand-ink">×</button>
            </div>
            <div className="mt-6 flex items-center gap-3 rounded-xl border border-brand-line px-4 py-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#07c160] text-white"><WechatMark className="h-7 w-7" /></span>
              <div>
                <p className="text-sm font-medium text-neutral-700">微信用户</p>
                <p className="mt-0.5 text-xs leading-5 text-neutral-500">允许后使用你的微信昵称、头像</p>
              </div>
            </div>
            <p className="mt-3 text-xs leading-5 text-neutral-500">允许后使用你的微信昵称、头像。拒绝将使用默认昵称、头像登录。</p>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <button type="button" onClick={() => startWechatLogin(true)} className="h-11 cursor-pointer rounded-xl bg-[#07c160] px-4 text-sm font-medium text-white transition hover:bg-[#06ad56]">允许</button>
              <button type="button" onClick={() => startWechatLogin(false)} className="h-11 cursor-pointer rounded-xl bg-brand-gray px-4 text-sm font-medium text-neutral-600 transition hover:bg-neutral-100">拒绝</button>
            </div>
          </div>
        </div>
      ) : null}
      {wechatRedirecting ? <WechatRedirectOverlay /> : null}
    </section>
  );
}

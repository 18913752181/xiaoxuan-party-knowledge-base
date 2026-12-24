"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

type Challenge = { id: string; qr: string; checkCode: string; expiresAt: number };
const endpoint = "/api/auth/wechat/qr";

async function send(action: string, values: Record<string, string | boolean> = {}, signal?: AbortSignal) {
  const response = await fetch(endpoint, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...values }), cache: "no-store", signal
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "微信登录暂不可用，请稍后重试。");
  return data;
}

export default function DesktopWechatLogin({ returnTo, disabled, agreementAccepted, onActiveChange }: {
  returnTo: string; disabled: boolean; agreementAccepted: boolean; onActiveChange: (active: boolean) => void;
}) {
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [starting, setStarting] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  async function start() {
    setError("");
    if (!agreementAccepted) {
      setError("请先阅读并勾选同意《小宣资料库用户服务协议》和《隐私政策》。");
      return;
    }
    setStarting(true);
    onActiveChange(true);
    setStatus("");
    setChallenge(null);
    try {
      const data = await send("start", { returnTo, agreementAccepted: true });
      if (!data.id || !data.qr) throw new Error("二维码生成失败，请重试。");
      setChallenge(data);
      setStatus("pending");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "二维码生成失败，请重试。");
      onActiveChange(false);
    } finally {
      setStarting(false);
    }
  }

  async function cancel() {
    if (challenge) {
      try {
        const data = await send("cancel", { id: challenge.id });
        if (data.status === "completed" && data.returnTo) {
          window.location.replace(data.returnTo);
          return;
        }
        if (data.status === "claiming") return;
      } catch {
        // Stop local polling. The short-lived challenge expires on the server.
      }
    }
    setChallenge(null);
    setStatus("");
    setError("");
    onActiveChange(false);
  }

  useEffect(() => {
    if (!challenge) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    let confirmed = false;

    async function check() {
      if (controller.signal.aborted) return;
      if (Date.now() > challenge!.expiresAt + (confirmed ? 60_000 : 0)) {
        setStatus("expired");
        return;
      }
      try {
        const data = await send("poll", { id: challenge!.id }, controller.signal);
        if (controller.signal.aborted) return;
        failures = 0;
        if (data.status === "completed" && data.returnTo) {
          window.location.replace(data.returnTo);
          return;
        }
        confirmed = confirmed || data.status === "approved" || data.status === "claiming";
        setStatus(data.status || "pending");
        setError("");
        if (["expired", "cancelled", "failed"].includes(data.status)) return;
      } catch {
        if (controller.signal.aborted) return;
        if (++failures >= 3) setError("网络连接不稳定，正在重试…");
      }
      timer = setTimeout(check, 2000);
    }
    void check();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [challenge]);

  const ended = ["expired", "cancelled", "failed"].includes(status);
  const label = status === "scanned" ? "已扫码，请在手机上确认登录" :
    status === "approved" || status === "claiming" ? "已确认，正在登录…" :
      status === "expired" ? "二维码已过期，请刷新" :
        status === "cancelled" ? "手机已取消登录" :
          status === "failed" ? "微信登录失败，请重新扫码" : "使用手机微信扫一扫";

  return (
    <div className="mb-6">
      <button type="button" onClick={start} disabled={disabled || starting || status === "claiming"} className="flex h-12 w-full items-center justify-center gap-2.5 rounded-full bg-[#07c160] font-medium text-white shadow-[0_8px_20px_rgba(7,193,96,0.22)] transition hover:bg-[#06ad56] disabled:cursor-not-allowed disabled:opacity-60">
        {starting ? "正在加载二维码…" : challenge ? "刷新微信登录二维码" : "微信扫码登录"}
      </button>
      {challenge ? (
        <div className="mt-4 rounded-2xl border border-[#d9eee0] bg-[#f7fcf8] px-5 py-5 text-center">
          {!ended ? <Image src={challenge.qr} alt="微信扫码登录二维码" width={220} height={220} unoptimized className="mx-auto h-[220px] w-[220px] rounded-xl bg-white" /> : null}
          <p className="mt-3 text-sm font-medium text-[#17633c]">{label}</p>
          {!ended ? <p className="mt-2 text-sm text-neutral-600">配对码 <strong className="ml-1 tracking-[0.14em] text-[#17633c]">{challenge.checkCode}</strong><span className="mt-1 block text-xs">请在微信内核对配对码并确认</span></p> : null}
          <button type="button" onClick={cancel} disabled={status === "claiming"} className="mt-3 text-sm text-neutral-500 underline disabled:opacity-40">使用邮箱登录</button>
        </div>
      ) : <p className="mt-2.5 text-center text-xs leading-6 text-neutral-500">扫码后，手机和电脑使用同一微信账号</p>}
      {error ? <p role="alert" className="mt-2 text-sm text-[#9a5245]">{error}</p> : null}
      <div className="my-6 flex items-center gap-4 text-[11px] tracking-[0.2em] text-neutral-300">
        <span className="h-px flex-1 bg-[#eee9e0]" />
        或使用邮箱验证码
        <span className="h-px flex-1 bg-[#eee9e0]" />
      </div>
    </div>
  );
}

"use client";

import LoadingCat from "@/components/LoadingCat";
import Image from "next/image";
import { useEffect, useState } from "react";

type Challenge = { id: string; qr: string; checkCode: string; expiresAt: number };
const endpoint = "/api/auth/wechat/qr";

async function send(action: string, values: Record<string, string | boolean> = {}, signal?: AbortSignal) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...values }),
    cache: "no-store",
    signal
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "微信登录暂不可用，请稍后重试。");
  return data;
}

export default function DesktopWechatLogin({ returnTo, disabled, agreementAccepted, onSuccess }: {
  returnTo: string;
  disabled: boolean;
  agreementAccepted: boolean;
  onSuccess?: () => void;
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
    setStatus("");
    setChallenge(null);
    try {
      const data = await send("start", { returnTo, agreementAccepted: true });
      if (!data.id || !data.qr) throw new Error("二维码生成失败，请重试。");
      setChallenge(data);
      setStatus("pending");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "二维码生成失败，请重试。");
    } finally {
      setStarting(false);
    }
  }

  useEffect(() => {
    if (!agreementAccepted && challenge) {
      setChallenge(null);
      setStatus("");
    }
  }, [agreementAccepted, challenge]);

  async function cancel() {
    if (challenge) {
      try {
        const data = await send("cancel", { id: challenge.id });
        if (data.status === "completed" && data.returnTo) {
          if (onSuccess) onSuccess();
          else window.location.replace(data.returnTo);
          return;
        }
        if (data.status === "claiming") return;
      } catch {
        // 停止本地轮询，短期凭证会在服务端自动过期。
      }
    }
    setChallenge(null);
    setStatus("");
    setError("");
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
          if (onSuccess) onSuccess();
          else window.location.replace(data.returnTo);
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
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [challenge, onSuccess]);

  if (status === "approved" || status === "claiming") return <LoadingCat message="已确认，正在登录…" />;

  const ended = ["expired", "cancelled", "failed"].includes(status);
  const label = status === "scanned" ? "已扫码，请在手机上确认登录" :
      status === "expired" ? "二维码已过期，请刷新" :
        status === "cancelled" ? "手机已取消登录" :
          status === "failed" ? "微信登录失败，请重新扫码" : "使用手机微信扫一扫";

  return (
    <div className="text-center">
      <h2 className="sr-only">使用微信扫码登录</h2>
      {challenge ? (
        <div className="mt-4">
          {!ended ? <Image src={challenge.qr} alt="微信扫码登录二维码" width={208} height={208} unoptimized className="mx-auto h-[208px] w-[208px] rounded-lg bg-white" /> : null}
          <p className="mt-3 text-sm font-medium text-[#17633c]">{label}</p>
          {!ended ? <p className="mt-2 text-sm text-neutral-600">配对码 <strong className="ml-1 tracking-[0.14em] text-[#17633c]">{challenge.checkCode}</strong><span className="mt-1 block text-xs leading-5">请在微信内核对配对码并确认</span></p> : null}
          <div className="mt-3 flex items-center justify-center gap-5">
            <button type="button" onClick={start} disabled={disabled || starting} className="min-h-11 cursor-pointer px-2 text-sm font-medium text-[#17633c] underline decoration-[#17633c]/30 underline-offset-4 hover:decoration-[#17633c] disabled:cursor-not-allowed disabled:opacity-50">
              {starting ? "正在刷新…" : "刷新二维码"}
            </button>
            <button type="button" onClick={cancel} className="min-h-11 cursor-pointer px-2 text-sm text-neutral-500 hover:text-neutral-700 disabled:opacity-40">取消扫码</button>
          </div>
        </div>
      ) : (
        <div>
          <button type="button" onClick={start} disabled={disabled || starting} className="flex h-12 w-full cursor-pointer items-center justify-center rounded-xl bg-[#07c160] font-medium text-white transition hover:bg-[#06ad56] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60">
            {starting ? "正在生成二维码…" : "使用微信扫一扫登录"}
          </button>
          <p className="mt-3 text-xs leading-5 text-neutral-500">请先勾选下方协议，再点击按钮生成二维码</p>
        </div>
      )}
      {error ? <p role="alert" className="mt-3 text-sm leading-6 text-[#9a5245]">{error}</p> : null}
    </div>
  );
}


"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { downloadMaterialFile, isAndroidWechat, unlockMaterialForDownload } from "@/lib/download-file";
import type { Material } from "@/lib/types";
import MaterialPurchasePreview from "@/components/MaterialPurchasePreview";

type Access = { allowed: boolean; remaining: number; status: string | null; jsapi: boolean; pendingOrder: string | null; codeUrl: string | null; resume: Record<string, string> | null };
type Plan = "single" | "pair" | "annual";
type BundlePreview = { name: string; price: string; count: number; live: boolean };
const qrUrl = (codeUrl: string) => "/api/payments/wechat/qrcode?url=" + encodeURIComponent(codeUrl);

async function invokeWechat(params: Record<string, string>): Promise<"ok" | "cancelled"> {
  const bridge = (window as Window & { WeixinJSBridge?: { invoke: (name: string, params: unknown, cb: (result: { err_msg?: string }) => void) => void } }).WeixinJSBridge;
  if (!bridge) throw Error("微信收银台暂不可用，请在微信内重新打开。");
  const result = await new Promise<{ err_msg?: string }>((resolve) => bridge.invoke("getBrandWCPayRequest", params, resolve));
  if (result.err_msg === "get_brand_wcpay_request:ok") return "ok";
  if ((result.err_msg || "").toLowerCase().includes("cancel")) return "cancelled";
  throw Error("微信支付未完成，请重试。");
}

export default function MaterialPurchaseCheckout({ material, hasPreview = false, bundlePreview }: {
  material: Material;
  hasPreview?: boolean;
  bundlePreview?: BundlePreview;
}) {
  const slug = material.slug || material.id;
  const page = "/membership/materials?slug=" + encodeURIComponent(slug);
  const endpoint = "/api/payments/materials?slug=" + encodeURIComponent(slug);
  const [plan, setPlan] = useState<Plan>("annual");
  const bundleLive = bundlePreview?.live === true;
  const login = "/login?redirect=" + encodeURIComponent(page + "&plan=" + plan);
  const [access, setAccess] = useState<Access | null>(null);
  const [guest, setGuest] = useState(false);
  const [message, setMessage] = useState("");
  const [androidWechat, setAndroidWechat] = useState(false);
  const [inWechat, setInWechat] = useState(false);
  const [browserLink, setBrowserLink] = useState("");
  const [showCopyField, setShowCopyField] = useState(false);
  const [busy, setBusy] = useState(false);
  const [order, setOrder] = useState("");
  const [annualOrder, setAnnualOrder] = useState(false);
  const [annualResume, setAnnualResume] = useState<Record<string, string> | null>(null);
  const [qr, setQr] = useState("");
  const [pollNonce, setPollNonce] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    if (bundlePreview && !bundleLive) return;
    const ctrl = new AbortController();
    const wechat = /MicroMessenger/i.test(navigator.userAgent);
    setInWechat(wechat);
    setAndroidWechat(isAndroidWechat());
    setBrowserLink("");
    setShowCopyField(false);
    const params = new URLSearchParams(location.search);
    const requestedPlan = params.get("plan");
    if (requestedPlan === "single" || requestedPlan === "pair" || requestedPlan === "annual") setPlan(requestedPlan);
    if (params.get("jsapi") === "error") setMessage("微信授权未完成，请重试。");
    fetch(endpoint, { signal: ctrl.signal, cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) return setGuest(true);
        if (!response.ok) throw Error("资料购买状态暂时无法读取，请刷新重试。");
        const data: Access = await response.json();
        if (ctrl.signal.aborted) return;
        setAccess(data);
        if (data.pendingOrder && !data.allowed) {
          setAnnualOrder(false);
          setAnnualResume(null);
          setOrder(data.pendingOrder);
          if (data.codeUrl) setQr(qrUrl(data.codeUrl));
        } else if (!data.allowed && data.remaining > 0 && !dialog.current?.open) dialog.current?.showModal();
      })
      .catch((error) => { if (!ctrl.signal.aborted) setMessage(error.message || "暂时无法读取购买状态。"); });
    return () => ctrl.abort();
  }, [endpoint, bundlePreview, bundleLive]);

  useEffect(() => {
    if (!order || access?.allowed) return;
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    async function poll() {
      try {
        const url = annualOrder
          ? "/api/payments/orders/" + encodeURIComponent(order)
          : endpoint + "&order=" + encodeURIComponent(order);
        const r = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
        if (ctrl.signal.aborted) return;
        if (r.status === 404 || r.status === 401) {
          setOrder(""); setQr(""); setAnnualOrder(false); setAnnualResume(null);
          if (r.status === 401) setGuest(true);
          return;
        }
        if (r.ok && annualOrder) {
          const data: { order?: { status?: string } } = await r.json();
          const status = data.order?.status;
          if (status === "paid") {
            const check = await fetch(endpoint, { signal: ctrl.signal, cache: "no-store" });
            if (check.ok) setAccess(await check.json());
            else setAccess((current) => current ? { ...current, allowed: true, status: "paid", pendingOrder: null, codeUrl: null, resume: null } : current);
            setOrder(""); setQr(""); setAnnualOrder(false); setAnnualResume(null);
            setMessage("支付成功，年度会员已开通，可以下载文件了。");
            return;
          }
          if (["failed", "refunded", "closed"].includes(status || "")) {
            setOrder(""); setQr(""); setAnnualOrder(false); setAnnualResume(null);
            setMessage("订单未完成，可重新购买。");
            return;
          }
        } else if (r.ok) {
          const next: Access = await r.json();
          if (ctrl.signal.aborted) return;
          setAccess(next);
          if (next.allowed || ["failed","refunded","closed"].includes(next.status || "")) {
            setOrder(""); setQr(""); setAnnualOrder(false); setAnnualResume(null);
            setMessage(next.allowed ? "支付成功，可以下载文件了。" : "订单未完成，可重新购买。");
            return;
          }
        }
      } catch {}
      if (!ctrl.signal.aborted && ++attempts < 40) timer = setTimeout(poll, 3000);
      else if (!ctrl.signal.aborted) setMessage("暂未确认付款，可以再次查询订单。");
    }
    void poll();
    return () => { ctrl.abort(); clearTimeout(timer); };
  }, [order, annualOrder, endpoint, access?.allowed, pollNonce]);

  async function cancelAfterWechat(outTradeNo: string, annual: boolean, resume: Record<string, string> | null) {
    setOrder(""); setQr(""); setAnnualOrder(false); setAnnualResume(null); setMessage("");
    let r: Response;
    try {
      r = await fetch(annual ? "/api/payments/orders/" + encodeURIComponent(outTradeNo) : "/api/payments/materials", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        ...(annual ? {} : { body: JSON.stringify({ order: outTradeNo }) })
      });
    } catch {
      setAnnualOrder(annual); setAnnualResume(annual ? resume : null); setOrder(outTradeNo);
      setMessage("网络异常，订单暂未取消，请查询付款结果。");
      return;
    }
    if (r.ok) return;
    const data: { error?: string } = await r.json().catch(() => ({}));
    if (r.status === 401) { setGuest(true); return; }
    setAnnualOrder(annual); setAnnualResume(annual ? resume : null); setOrder(outTradeNo);
    setMessage(r.status === 409 ? "订单状态已变化，正在确认付款结果…" : (data.error || "订单暂未取消，请查询付款结果。"));
    setPollNonce((n) => n + 1);
  }

  async function purchase() {
    if (!access || order || inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setMessage("");
    try {
      const annual = !bundleLive && plan === "annual";
      const jsapi = access.jsapi && /MicroMessenger/i.test(navigator.userAgent);
      const url = annual
        ? (jsapi ? "/api/payments/wechat/jsapi/orders" : "/api/payments/wechat/orders")
        : "/api/payments/materials";
      const r = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(annual ? { planCode: "annual" } : { slug, plan: bundleLive ? "bundle" : plan, jsapi })
      });
      const data = await r.json();
      if (data.needOAuth) {
        location.href = "/api/payments/wechat/oauth?return=" + encodeURIComponent(page + "&plan=" + plan);
        return;
      }
      if (r.status === 401) { setGuest(true); return; }
      if (!r.ok) throw Error(data.error || "创建订单失败。");
      setAnnualOrder(annual);
      setAnnualResume(annual && data.payParams ? data.payParams : null);
      setOrder(data.outTradeNo);
      if (data.payParams) {
        const result = await invokeWechat(data.payParams);
        if (result === "cancelled") await cancelAfterWechat(data.outTradeNo, annual, data.payParams);
      } else if (data.codeUrl) {
        setQr(qrUrl(data.codeUrl));
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "支付暂不可用。");
    } finally { inFlight.current = false; setBusy(false); }
  }

  async function manageOrder(cancel: boolean) {
    if (!order || inFlight.current) return;
    inFlight.current = true; setBusy(true); setMessage("");
    try {
      if (cancel) {
        if (annualOrder) return;
        const r = await fetch("/api/payments/materials", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order }) });
        const next = await r.json();
        if (!r.ok) throw Error(next.error || "无法取消订单。");
        setOrder(""); setQr(""); setAnnualOrder(false); setAnnualResume(null);
        const check = await fetch(endpoint, { cache: "no-store" });
        if (check.ok) setAccess(await check.json());
      } else {
        const resume = annualOrder ? annualResume : access?.resume;
        if (resume) {
          const result = await invokeWechat(resume);
          if (result === "cancelled") await cancelAfterWechat(order, annualOrder, resume);
        }
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "请稍后重试。");
    } finally { setPollNonce((n) => n + 1); inFlight.current = false; setBusy(false); }
  }

  async function download(redeem = false) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setMessage("");
    try {
      const url = material.file_url;
      const unlockOnly = redeem && androidWechat && url;
      const result = unlockOnly ? await unlockMaterialForDownload(url) : await downloadMaterialFile(material, redeem);
      setMessage(result.ok ? (unlockOnly ? "已解锁，点击「用浏览器下载」继续。" : "已发起下载，请查看浏览器的下载提示。") : result.error || "下载失败，请重试。");
      if (result.needsLogin) setGuest(true);
      if (redeem) {
        const check = await fetch(endpoint, { cache: "no-store" });
        if (check.ok) setAccess(await check.json());
      }
    } catch { setMessage("网络异常，请稍后重试。"); }
    finally { inFlight.current = false; setBusy(false); }
  }

  async function prepareBrowserLink() {
    if (!material.file_url || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setBrowserLink("");
    setShowCopyField(false);
    setMessage("");
    try {
      const response = await fetch(material.file_url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ browserLink: true })
      });
      const data = await response.json();
      if (response.status === 401) setGuest(true);
      if (!response.ok) throw Error(data.error || "暂时无法生成下载链接。");
      const url = new URL(material.file_url, location.origin);
      url.searchParams.set("ticket", data.ticket);
      url.searchParams.set("handoff", "1");
      if (androidWechat) {
        location.assign(url.href);
        return;
      }
      setBrowserLink(url.href);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "暂时无法生成下载链接。");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function copyBrowserLink() {
    try {
      await navigator.clipboard.writeText(browserLink);
      setMessage("已复制，请粘贴到手机浏览器打开。");
    } catch {
      setShowCopyField(true);
      setMessage("请长按复制链接，再到手机浏览器打开。");
    }
  }

  const button = "mt-4 min-h-11 w-full rounded-xl border border-[#e0cfaa] bg-[#f4ead6] px-4 py-2 text-sm font-semibold text-[#5d4729] hover:bg-[#eee0c4] disabled:opacity-50";
  const purchasing = guest || (access && !access.allowed && (bundleLive || !access.remaining) && !order);
  const description = material.description?.trim();

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Link href="/library/materials" className="text-sm text-neutral-600">返回资料列表</Link>
      <section className="mt-4 rounded-2xl border border-brand-line bg-white p-5">
        <div className="flex items-start gap-4 sm:gap-6">
          <div aria-hidden="true" className="flex aspect-[3/4] w-24 shrink-0 flex-col justify-between rounded-xl bg-[#f2efe8] p-3 text-[#76624c] sm:w-32 sm:p-4">
            <span className="line-clamp-4 text-xs font-semibold leading-relaxed sm:text-sm">{material.title}</span>
            <span className="border-t border-[#d9d1c6] pt-2 text-xs uppercase">{material.file_type}</span>
          </div>
          <div className="min-w-0">
            <h1 className="break-words text-xl font-semibold leading-snug text-brand-ink sm:text-2xl">{material.title}</h1>
            {description && description !== "待补充" ? <p className="mt-3 line-clamp-4 whitespace-pre-line text-sm leading-relaxed text-neutral-600">{description}</p> : null}
          </div>
        </div>
        {hasPreview ? <MaterialPurchasePreview key={slug} slug={slug} /> : null}
        {bundlePreview ? <>
          <div className="mt-7 rounded-xl border border-[#796031] bg-[#fffdf7] px-4 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">{bundlePreview.name}</h2>
              <strong>¥{bundlePreview.price}／套</strong>
            </div>
            <p className="mt-1 text-sm text-neutral-600">含当前资料，共 {bundlePreview.count} 份资料</p>
          </div>
          {bundleLive ? (
            purchasing && (guest
              ? <Link href={login} className={button + " block text-center"}>登录并获取资料包</Link>
              : <button type="button" className={button} disabled={busy} onClick={() => void purchase()}>{busy ? "正在发起支付…" : "获取资料包"}</button>)
          ) : (
            <button type="button" className={button} onClick={() => setMessage("购买流程预览，暂未接入资料包支付。")}>获取资料包</button>
          )}
        </> : purchasing ? <>
          <fieldset className="mt-7 grid min-w-0 gap-3">
            <legend className="mb-3 text-base font-semibold">选择获取方式</legend>
            {([
              ["single", "单份下载", "当前文件", "3.90"],
              ["pair", "双份优惠", "当前文件＋购后任选一份", "4.90"],
              ["annual", "年度会员", "全年会员资料免费下载", "99／年"]
            ] as const).map(([key, title, detail, amount]) => (
              <label key={key} className={"relative flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-xl border px-4 py-4 min-h-20" + (plan === key ? "border-[#796031] bg-[#fffdf7]" : "border-brand-line")}>
                {key === "annual" ? <span className="absolute -top-2.5 right-3 rounded-md border border-[#bfe7cc] bg-[#e8f7ec] px-2 py-0.5 whitespace-nowrap text-[11px] font-semibold leading-4 text-[#25834a]">立省 85%</span> : null}
                <input type="radio" name="material-plan" className="h-4 w-4 shrink-0 accent-[#796031]" checked={plan === key} onChange={() => setPlan(key)} disabled={busy} />
                <span className="min-w-0 flex-1"><strong className="block text-sm">{title}</strong><small className="text-neutral-600">{detail}</small></span>
                <strong className="shrink-0">¥{amount}</strong>
              </label>
            ))}
          </fieldset>
          {plan === "annual" ? <div className="mt-4 border-l-2 border-[#b8dcc4] pl-4 text-xs leading-5 text-neutral-500">
            <ul className="space-y-1.5">
              {["会员范围内资料免费下载", "持续获取新增会员资料", "覆盖全年常见实务工作场景"].map((item) => (
                <li key={item} className="flex items-center gap-2"><span aria-hidden="true">✓</span>{item}</li>
              ))}
            </ul>
          </div> : null}
          {guest ? <Link href={login} className={button + " block text-center"}>登录并获取文档</Link> : <button type="button" className={button} disabled={busy} onClick={() => void purchase()}>{busy ? "正在发起支付…" : (plan === "annual" ? "开通年度会员" : "获取文档")}</button>}
        </> : null}
        {!guest && access?.allowed ? <>
          {androidWechat ? (
            <button type="button" className={button} disabled={busy || !material.file_url} onClick={() => void prepareBrowserLink()}>{busy ? "正在准备下载…" : "用浏览器下载"}</button>
          ) : <button type="button" className={button} disabled={busy} onClick={() => void download()}>下载文件</button>}
          {inWechat && !androidWechat && material.file_url ? <div className="mt-2">
            <button type="button" className="min-h-11 w-full rounded-xl border border-brand-line px-4 text-sm font-semibold text-brand-ink disabled:opacity-50" disabled={busy} onClick={() => void prepareBrowserLink()}>
              {browserLink ? "重新生成下载链接" : "用浏览器下载"}
            </button>
            {browserLink ? <>
              <p className="mt-3 text-sm text-neutral-600">链接 5 分钟内有效，请在浏览器打开后下载。</p>
              <div className="flex flex-wrap gap-x-4 text-sm underline">
                <a href={browserLink} rel="noreferrer" className="inline-flex min-h-11 items-center">打开下载链接</a>
                <button type="button" className="min-h-11 underline" onClick={() => void copyBrowserLink()}>复制链接</button>
              </div>
              {showCopyField ? <input type="text" readOnly aria-label="下载链接" value={browserLink} onFocus={(event) => event.currentTarget.select()} className="w-full rounded-lg border border-brand-line p-2 text-sm" /> : null}
            </> : null}
          </div> : null}
          {access.remaining > 0 ? <Link href="/library/materials" className="mt-3 block text-sm text-neutral-600">剩余 {access.remaining} 次免费下载机会 · 去选资料</Link> : null}
        </> : null}
        {!guest && access && !access.allowed && !order && access.remaining > 0 ? (
          <button type="button" className={button} disabled={busy} onClick={() => dialog.current?.showModal()}>使用 1 次免费下载</button>
        ) : null}
        {!guest && order ? <div className="mt-4 text-center">
          {qr ? <>
            {/* eslint-disable-next-line @next/next/no-img-element -- Dynamic payment QR code */}
            <img src={qr} width="224" height="224" alt="微信支付二维码" className="mx-auto" />
            <p className="text-sm text-neutral-600">请用微信扫码支付</p>
          </> : null}
          <button type="button" className="mt-2 min-h-11 px-3 text-sm underline" onClick={() => setPollNonce((n) => n + 1)}>查询付款结果</button>
          {(annualOrder ? annualResume : access?.resume) ? <button type="button" disabled={busy} className="min-h-11 px-3 text-sm underline" onClick={() => void manageOrder(false)}>继续微信支付</button> : null}
          {!annualOrder ? <button type="button" disabled={busy} className="min-h-11 px-3 text-sm underline" onClick={() => void manageOrder(true)}>取消订单</button> : null}
        </div> : null}
        {!bundlePreview && !guest && !access && !message ? <p className="mt-4 text-sm text-neutral-600">正在核验下载权益…</p> : null}
        {message ? <p className="mt-3 text-sm text-neutral-700" role="status">{message}</p> : null}

        <dialog ref={dialog} className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl p-5 backdrop:bg-black/50" aria-labelledby="material-redeem-title">
          <h2 id="material-redeem-title" className="font-semibold">
            {access && access.remaining > 1
              ? `您还剩 ${access.remaining} 次免费下载机会，是否使用 1 次？`
              : "您仅剩 1 次免费下载机会，是否使用？"}
          </h2>
          <p className="mt-2 break-words text-sm">{material.title}</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" autoFocus className="min-h-11 px-3 text-sm" onClick={() => dialog.current?.close()}>取消</button>
            <button type="button" className="min-h-11 rounded-lg bg-brand-ink px-3 text-sm text-white" onClick={() => { dialog.current?.close(); void download(true); }}>确认下载</button>
          </div>
        </dialog>
      </section>
    </main>
  );
}

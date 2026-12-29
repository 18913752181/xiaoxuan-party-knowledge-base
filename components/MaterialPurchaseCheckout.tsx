
"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { downloadAuthenticatedUrl, downloadMaterialFile } from "@/lib/download-file";
import type { Material } from "@/lib/types";
import MaterialPurchasePreview from "@/components/MaterialPurchasePreview";

import type { AnnualQuote } from "@/lib/annual-upgrade";

type Access = { quote?: AnnualQuote | null; memberDownload?: boolean; bundleCount?: number; bundleOrder?: string; pendingPlan?: Plan; allowed: boolean; remaining: number; status: string | null; jsapi: boolean; pendingOrder: string | null; codeUrl: string | null; resume: Record<string, string> | null };
type Plan = "bundle" | "single" | "pair" | "annual";
type BundlePreview = { name: string; price: string; count: number; live: boolean };
async function downloadBundle(order: string | undefined, slug: string, count: number) {
  const query = order ? new URLSearchParams({ order }) : new URLSearchParams({ slug });
  if (/MicroMessenger/i.test(navigator.userAgent)) {
    const endpoint = "/api/content-units/batch-download?";
    const response = await fetch(endpoint + query + "&browserLink=1&count=" + count, { cache: "no-store" });
    const data = await response.json();
    if (!response.ok || !data.ticket) return data.error || "资料包下载失败，请重试。";
    query.set("ticket", data.ticket);
    query.set("handoff", "1");
    window.location.assign(endpoint + query);
    return "资料包已就绪，请点击下载。";
  }
  const result = await downloadAuthenticatedUrl(
    "/api/content-units/batch-download?" + query, "资料包.zip", false, count
  );
  return result.ok ? "已发起资料包下载，共 " + count + " 份。" : result.error || "下载失败，请重试。";
}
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
  const [plan, setPlan] = useState<Plan>(bundlePreview ? "bundle" : "annual");
  const [previousPlan, setPreviousPlan] = useState<Plan>(bundlePreview ? "bundle" : "single");
  const annualPanel = useRef<HTMLDivElement>(null);
  const bundleLive = bundlePreview?.live === true;
  const login = "/login?redirect=" + encodeURIComponent(page + "&plan=" + plan);
  const [access, setAccess] = useState<Access | null>(null);
  useEffect(() => {
    document.title = (access?.allowed ? "下载" : "资料详情") + " | 小宣资料库";
  }, [access?.allowed]);

  const [guest, setGuest] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [order, setOrder] = useState("");
  const [annualAmount, setAnnualAmount] = useState<number | null>(null);
  const [annualOrder, setAnnualOrder] = useState(false);
  const [annualResume, setAnnualResume] = useState<Record<string, string> | null>(null);
  const [qr, setQr] = useState("");
  const [pollNonce, setPollNonce] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    if (bundlePreview && !bundleLive) return;
    const ctrl = new AbortController();
    const params = new URLSearchParams(location.search);
    const requestedPlan = params.get("plan");
    if (requestedPlan === "annual") setPlan("annual");
    if (requestedPlan === "single" || requestedPlan === "pair") setPlan(requestedPlan);
    if (params.get("jsapi") === "error") setMessage("微信授权未完成，请重试。");
    fetch(endpoint, { signal: ctrl.signal, cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) return setGuest(true);
        if (!response.ok) throw Error("资料购买状态暂时无法读取，请刷新重试。");
        const data: Access = await response.json();
        if (ctrl.signal.aborted) return;
        setAccess(data);
        if (requestedPlan !== "annual" && (data.allowed || data.remaining > 0)) {
          setPlan(current => current === "annual" ? "single" : current);
        }
        if (data.pendingOrder && !data.allowed) {
          setAnnualOrder(false);
          setAnnualResume(null);
          if (data.pendingPlan) setPlan(data.pendingPlan);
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
          if (next.status === "paid" && next.bundleOrder === order) {
            setMessage("支付成功，正在下载资料包。若未开始，请点击「下载资料包 ZIP」。");
            setOrder(""); setQr("");
            if (/MicroMessenger/i.test(navigator.userAgent)) {
              setMessage("支付成功，请点击「下载资料包 ZIP」。");
              return;
            }
            setBusy(true);
            try {
              setMessage(await downloadBundle(order, slug, next.bundleCount ?? 0));
            } catch {
              setMessage("资料包下载失败，请重新下载。");
            } finally {
              setBusy(false);
            }
            return;
          }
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
  }, [order, annualOrder, endpoint, access?.allowed, pollNonce, slug]);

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
      const annual = plan === "annual";
      const jsapi = access.jsapi && /MicroMessenger/i.test(navigator.userAgent);
      const url = annual
        ? (jsapi ? "/api/payments/wechat/jsapi/orders" : "/api/payments/wechat/orders")
        : "/api/payments/materials";
      const r = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(annual ? { planCode: "annual" } : { slug, plan, count: bundlePreview?.count, jsapi })
      });
      const data = await r.json();
      if (data.needOAuth) {
        location.href = "/api/payments/wechat/oauth?return=" + encodeURIComponent(page + "&plan=" + plan);
        return;
      }
      if (r.status === 401) { setGuest(true); return; }
      if (!r.ok) throw Error(data.error || "创建订单失败。");
      if (annual) setAnnualAmount(data.amountTotal);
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
      const result = await downloadMaterialFile(material, redeem);
      setMessage(result.ok ? "已发起下载，请查看下载提示。" : result.error || "下载失败，请重试。");
      if (result.needsLogin) setGuest(true);
      if (redeem) {
        const check = await fetch(endpoint, { cache: "no-store" });
        if (check.ok) setAccess(await check.json());
      }
    } catch { setMessage("网络异常，请稍后重试。"); }
    finally { inFlight.current = false; setBusy(false); }
  }

  const bundleCount = access?.bundleOrder ? access.bundleCount : access?.memberDownload && bundleLive ? bundlePreview?.count : 0;

  async function downloadZip() {
    if (!bundleCount || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage("正在准备资料包…");
    try {
      setMessage(await downloadBundle(access?.bundleOrder, slug, bundleCount));
    } catch {
      setMessage("资料包下载失败，请重新下载。");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const button = "mt-4 min-h-11 w-full rounded-xl border border-[#e0cfaa] bg-[#f4ead6] px-4 py-2 text-sm font-semibold text-[#5d4729] hover:bg-[#eee0c4] disabled:opacity-50";
  const purchasing = guest || (access && !access.allowed && !access.remaining && !order);
  const options: [Plan, string, string, string][] = [
    ["single", "一份", "当前文件", "3.90"],
    ["pair", "双份", "当前文件＋购后任选一份", "4.90"],
    bundlePreview
      ? ["bundle", "资料包", bundlePreview.name + " · 共 " + bundlePreview.count + " 份 · ZIP", bundlePreview.price]
      : ["annual", "年度会员", "在线预览全文 · 全年资料免费下载", (access?.quote ? (access.quote.amountTotal / 100).toFixed(2) : "99") + "／年"]
  ];

  const credit = !access?.memberDownload && access?.quote?.discount ? access.quote : null;
  const creditText = credit
    ? "7天内购买年卡，可抵扣" + (credit.purchaseDay === credit.today ? "今日" : credit.purchaseDay)
      + "已付资料费 ¥" + (credit.discount / 100).toFixed(2)
    : "";

  const annualSelected = plan === "annual" && !order && !access?.memberDownload;
  const showAnnualLink = !order && !access?.memberDownload && (bundleLive || (!purchasing && credit));

  function expandAnnual() {
    setPreviousPlan(plan === "annual" ? "single" : plan);
    setPlan("annual");
    setMessage("");
    requestAnimationFrame(() => annualPanel.current?.scrollIntoView({ block: "center" }));
  }

  const pendingOption = options.find(item => item[0] === plan);

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Link href="/library/materials" className="text-sm text-neutral-600">返回资料列表</Link>
      <section className="mt-4 rounded-2xl border border-brand-line bg-white p-5">
        {hasPreview ? <MaterialPurchasePreview key={slug} slug={slug} /> : null}
        {!access?.memberDownload && hasPreview && (
          <div className="mt-3 rounded-xl bg-[#fff9ec] px-4 py-3 text-sm leading-6 text-[#75562b]">
            <p className="flex items-start gap-2">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="mt-1 h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
              <span>年卡会员无需下载，可在线预览全文。</span>
            </p>
            {!credit && !annualSelected && !order && (guest || access) && <button type="button" disabled={busy} className="font-semibold underline underline-offset-4" onClick={expandAnnual}>查看年卡权益</button>}
          </div>
        )}
        <h1 className="mt-5 text-base font-semibold">{material.title}</h1>
        {!annualSelected && (purchasing || (bundlePreview && !bundleLive)) ? <>
          <fieldset className="mt-7 grid min-w-0 gap-3">
            <legend className="mb-3 text-base font-semibold">选择获取方式</legend>
            {options.map(([key, title, detail, amount]) => (
              <label key={key} className={"relative flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-xl border px-4 py-4 min-h-20" + (plan === key ? "border-[#796031] bg-[#fffdf7]" : "border-brand-line")}>
                {key === "annual" ? <span className="absolute -top-2.5 right-3 rounded-md border border-[#bfe7cc] bg-[#e8f7ec] px-2 py-0.5 whitespace-nowrap text-[11px] font-semibold leading-4 text-[#25834a]">立省 85%</span> : null}
                <input type="radio" name="material-plan" className="h-4 w-4 shrink-0 accent-[#796031]" checked={plan === key} onChange={() => setPlan(key)} disabled={busy || Boolean(bundlePreview && !bundleLive)} />
                <span className="min-w-0 flex-1"><strong className="block text-sm">{title}</strong><small className="text-neutral-600">{detail}</small>
                  {key === "annual" && credit && <small className="mt-1 block leading-5 text-[#80612e]">{creditText}</small>}
                </span>
                <strong className="shrink-0">¥{amount}</strong>
              </label>
            ))}
          </fieldset>
          {bundlePreview && !bundleLive ? <p className="mt-3 text-sm">资料包购买预览</p> : guest ? <Link href={login} className={button + " block text-center"}>登录并获取{plan === "bundle" ? "资料包" : "文档"}</Link> : <button type="button" className={button} disabled={busy} onClick={() => void purchase()}>{busy ? "正在发起支付…" : (plan === "annual" ? "开通年度会员" : plan === "bundle" ? "获取资料包" : "获取文档")}</button>}
        </> : null}
        {!annualSelected && !guest && access?.allowed ? <>
          {bundleCount ? (
            <button type="button" className={button} disabled={busy} onClick={() => void downloadZip()}>
              {busy ? "正在准备下载…" : "下载资料包 ZIP（" + bundleCount + " 份）"}
            </button>
          ) : null}
          <button type="button" className={bundleCount ? "mt-2 min-h-11 w-full text-sm text-neutral-600 underline" : button}
            disabled={busy} onClick={() => void download()}>
            {bundleCount ? "仅下载当前文件" : "下载文件"}
          </button>
          {access.remaining > 0 ? <Link href="/library/materials" className="mt-3 block text-sm text-neutral-600">剩余 {access.remaining} 次免费下载机会 · 去选资料</Link> : null}
        </> : null}
        {!annualSelected && !guest && access && !access.allowed && !order && access.remaining > 0 ? (
          <button type="button" className={button} disabled={busy} onClick={() => dialog.current?.showModal()}>使用 1 次免费下载</button>
        ) : null}
        {showAnnualLink && !annualSelected ? (
          <button type="button" disabled={busy} onClick={expandAnnual} aria-expanded={false}
            className="mt-4 block w-full rounded-xl border border-[#e0cfaa] bg-[#fff9ec] px-4 py-3 text-left text-[#75562b]">
            <span className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
              <span>开通年度会员</span>
              <span>实付 ¥{(access?.quote ? access.quote.amountTotal / 100 : 99).toFixed(2)}</span>
            </span>
            {credit && <span className="mt-1 block text-xs leading-5">{creditText}</span>}
          </button>
        ) : null}
        {annualSelected && (guest || access) ? (
          <div ref={annualPanel} className="mt-7">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold">选择获取方式</h2>
              <button type="button" disabled={busy} className="min-h-11 text-sm text-neutral-600 underline underline-offset-4"
                onClick={() => setPlan(previousPlan)}>其他获取方式</button>
            </div>
            <div className="rounded-xl border border-[#796031] bg-[#fffdf7] p-4 text-sm">
              <div className="flex items-center justify-between font-semibold">
                <span>年度会员</span>
                <span>¥{(access?.quote ? access.quote.amountTotal / 100 : 99).toFixed(2)}／年</span>
              </div>
              {credit && <p className="mt-2 text-xs leading-5 text-[#80612e]">{creditText}</p>}
              <ul className="mt-4 space-y-2 border-t border-[#e0cfaa] pt-3 text-neutral-600">
                {["在线预览全文", "全站资料下载，重复下载不限次", "新增资料持续更新", "多份资料打包下载 ZIP"].map(item => (
                  <li key={item} className="flex gap-2"><span aria-hidden="true" className="text-[#796031]">✓</span>{item}</li>
                ))}
              </ul>
            </div>
            {guest ? <Link href={login} className={button + " block text-center"}>开通年度会员</Link> :
              <button type="button" className={button} disabled={busy} onClick={() => void purchase()}>
                {busy ? "正在发起支付…" : "开通年度会员"}
              </button>}
          </div>
        ) : null}
        {!guest && order ? <div className="mt-4 text-center">
          {annualOrder && annualAmount !== null && <p className="text-sm">年卡实付 ¥{(annualAmount / 100).toFixed(2)}</p>}
          {!annualOrder ? <p className="text-sm">{pendingOption?.[1]} · ¥{pendingOption?.[3]}</p> : null}
          {qr ? <>
            {/* eslint-disable-next-line @next/next/no-img-element -- Dynamic payment QR code */}
            <img src={qr} width="224" height="224" alt="微信支付二维码" className="mx-auto" />
            <p className="text-sm text-neutral-600">请用微信扫码支付</p>
          </> : null}
          <button type="button" className="mt-2 min-h-11 px-3 text-sm underline" onClick={() => setPollNonce((n) => n + 1)}>查询付款结果</button>
          {(annualOrder ? annualResume : access?.resume) ? <button type="button" disabled={busy} className="min-h-11 px-3 text-sm underline" onClick={() => void manageOrder(false)}>继续微信支付</button> : null}
          {!annualOrder ? <button type="button" disabled={busy} className="min-h-11 px-3 text-sm underline" onClick={() => void manageOrder(true)}>取消订单</button> : null}
        </div> : null}
        {(!bundlePreview || bundleLive) && !guest && !access && !message ? <p className="mt-4 text-sm text-neutral-600">正在核验下载权益…</p> : null}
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

import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { applyAuthCookies } from "@/lib/server-auth";
import { loginWithWechatOpenid } from "@/lib/wechat-login";
import { wechatLoginReturn } from "@/lib/wechat-profile";
import { exchangeWechatOauthCode, wechatOauthConfigured, wechatOauthUrl } from "@/lib/wechat-pay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const endpoint = "/api/auth/wechat/qr";
const desktopCookie = "wx_qr_browser";
const oauthCookie = "wx_qr_oauth";
const approvalCookie = "wx_qr_approval";
const lifetime = 5 * 60_000;
const maxJobs = 1000;
const idPattern = /^[a-f0-9]{32}$/;
const secretPattern = /^[a-f0-9]{64}$/;
type Tokens = Awaited<ReturnType<typeof loginWithWechatOpenid>>;
type Status = "pending" | "scanned" | "approved" | "claiming" | "completed" | "cancelled" | "failed";
type Job = {
  id: string;
  desktopSecret: string;
  checkCode: string;
  returnTo: string;
  expiresAt: number;
  status: Status;
  openid?: string;
  approvalSecret?: string;
  tokens?: Tokens;
};

// Every operation uses this same Node route module. The deployment runs one web
// process; restarting it simply invalidates the short-lived QR codes.
const jobs = new Map<string, Job>();
const starts = new Map<string, { count: number; expiresAt: number }>();

function siteUrl() {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://xiaoxuanvip.com").replace(/\/$/, "");
}
function sameOrigin(request: Request) {
  return request.headers.get("origin") === new URL(siteUrl()).origin;
}
function randomSecret() {
  return crypto.randomBytes(32).toString("hex");
}
function equal(a: string | undefined, b: string | undefined) {
  if (!a || !b) return false;
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
function findJob(id: unknown) {
  if (typeof id !== "string" || !idPattern.test(id)) return undefined;
  const job = jobs.get(id);
  if (!job || job.expiresAt <= Date.now()) {
    jobs.delete(id);
    return undefined;
  }
  return job;
}
function clearExpired() {
  const now = Date.now();
  jobs.forEach((job, id) => { if (job.expiresAt <= now) jobs.delete(id); });
  starts.forEach((entry, ip) => { if (entry.expiresAt <= now) starts.delete(ip); });
}
function secretFor(name: string, id: string) {
  const [cookieId, secret] = (cookies().get(name)?.value || "").split(".");
  return cookieId === id && secretPattern.test(secret || "") ? secret : undefined;
}
function setCookie(response: NextResponse, name: string, value: string, age = lifetime / 1000) {
  response.cookies.set(name, value, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: endpoint, maxAge: age
  });
}
function json(value: unknown, status = 200) {
  return NextResponse.json(value, { status, headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
}
function html(title: string, message: string, form = "") {
  return new NextResponse(
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>小宣资料库</title><style>body{box-sizing:border-box;margin:0;padding:54px 22px;background:#f7f8f7;color:#242724;font:16px/1.65 system-ui,sans-serif}main{max-width:420px;margin:auto;padding:34px 25px;border:1px solid #e4e9e6;border-radius:22px;background:#fff;text-align:center}h1{font-size:22px;margin:0 0 16px}p{color:#626d65;font-size:15px}strong{display:block;margin:16px auto;font-size:29px;letter-spacing:.2em;color:#17633c}button{display:block;box-sizing:border-box;width:100%;padding:13px;border:0;border-radius:22px;background:#07c160;color:#fff;font-size:16px;margin-top:16px}button.cancel{background:#f1f3f1;color:#555}</style></head><body><main><h1>' +
    title + '</h1><p>' + message + '</p>' + form + '</main></body></html>',
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" } }
  );
}
function expiredPage() {
  return html("二维码已失效", "请在电脑登录页面刷新二维码后重新扫描。");
}

async function start(request: Request, returnTo: unknown) {
  if (!wechatOauthConfigured()) return json({ error: "微信登录暂不可用，请使用邮箱验证码登录。" }, 503);
  clearExpired();
  const previousId = (cookies().get(desktopCookie)?.value || "").split(".")[0];
  const previous = findJob(previousId);
  if (previous && equal(previous.desktopSecret, secretFor(desktopCookie, previous.id))) {
    if (previous.status === "claiming") return json({ error: "正在完成上次登录，请稍候。" }, 409);
    jobs.delete(previous.id);
  }
  const ip = request.headers.get("x-real-ip") || "unknown";
  const limit = starts.get(ip);
  if (jobs.size >= maxJobs || (limit && limit.count >= 20)) return json({ error: "二维码请求过于频繁，请稍后重试。" }, 429);
  starts.set(ip, { count: (limit?.count || 0) + 1, expiresAt: limit?.expiresAt || Date.now() + 60_000 });
  const job: Job = {
    id: crypto.randomBytes(16).toString("hex"),
    desktopSecret: randomSecret(),
    checkCode: crypto.randomInt(0, 1_000_000).toString().padStart(6, "0"),
    returnTo: wechatLoginReturn(typeof returnTo === "string" ? returnTo : null),
    expiresAt: Date.now() + lifetime,
    status: "pending"
  };
  const scanUrl = siteUrl() + endpoint + "?mode=scan&id=" + job.id;
  const qr = await QRCode.toDataURL(scanUrl, { width: 440, margin: 4, errorCorrectionLevel: "M" });
  jobs.set(job.id, job);
  setTimeout(() => { if (jobs.get(job.id) === job && job.expiresAt <= Date.now()) jobs.delete(job.id); }, lifetime + 1000).unref();
  const response = json({ id: job.id, qr, checkCode: job.checkCode, expiresAt: job.expiresAt });
  setCookie(response, desktopCookie, job.id + "." + job.desktopSecret);
  return response;
}
async function poll(job: Job) {
  if (job.status === "approved") {
    // Claim synchronously before exchanging the identity, so concurrent polls
    // cannot create multiple sessions.
    const openid = job.openid;
    if (!openid) return json({ status: "failed" });
    job.status = "claiming";
    job.expiresAt = Date.now() + 60_000;
    try {
      job.tokens = await loginWithWechatOpenid(openid);
      job.status = "completed";
      job.openid = undefined;
      job.approvalSecret = undefined;
      job.expiresAt = Date.now() + 60_000;
      setTimeout(() => { if (jobs.get(job.id) === job) jobs.delete(job.id); }, 61_000).unref();
    } catch {
      job.status = "failed";
      job.openid = undefined;
      job.approvalSecret = undefined;
    }
  }
  if (job.status === "completed" && job.tokens) {
    const response = json({ status: "completed", returnTo: job.returnTo });
    applyAuthCookies(response, job.tokens);
    setCookie(response, desktopCookie, "", 0);
    return response;
  }
  return json({ status: job.status });
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const mode = params.get("mode");

  if (mode === "scan") {
    if (!/MicroMessenger/i.test(request.headers.get("user-agent") || "")) {
      return html("使用微信扫一扫", "请用手机微信扫描电脑登录页面显示的二维码。");
    }
    const job = findJob(params.get("id"));
    if (!job) return expiredPage();
    if (job.status === "scanned" && equal(job.approvalSecret, secretFor(approvalCookie, job.id))) {
      return NextResponse.redirect(siteUrl() + endpoint + "?mode=confirm&id=" + job.id, 302);
    }
    if (job.status !== "pending") return expiredPage();
    const state = randomSecret();
    const response = NextResponse.redirect(wechatOauthUrl(state, endpoint + "?mode=callback", "snsapi_base"), 302);
    setCookie(response, oauthCookie, job.id + "." + state);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }

  if (mode === "callback") {
    const [id, expected] = (cookies().get(oauthCookie)?.value || "").split(".");
    const job = findJob(id);
    const code = params.get("code");
    if (!job || job.status !== "pending" || !secretPattern.test(expected || "") || !equal(expected, params.get("state") || undefined)) return expiredPage();
    if (!code || code === "authdeny") return html("微信授权已取消", "如需登录，请返回电脑重新扫码。");
    let openid: string;
    try {
      openid = (await exchangeWechatOauthCode(code)).openid;
    } catch {
      return html("微信授权失败", "请返回电脑刷新二维码后重试。");
    }
    if (findJob(id) !== job || job.status !== "pending") return expiredPage();
    job.status = "scanned";
    job.openid = openid;
    job.approvalSecret = randomSecret();
    const response = NextResponse.redirect(siteUrl() + endpoint + "?mode=confirm&id=" + job.id, 302);
    setCookie(response, oauthCookie, "", 0);
    setCookie(response, approvalCookie, job.id + "." + job.approvalSecret);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }

  if (mode === "confirm") {
    const job = findJob(params.get("id"));
    if (!job || job.status !== "scanned" || !equal(job.approvalSecret, secretFor(approvalCookie, job.id))) return expiredPage();
    const form = "<strong>" + job.checkCode + "</strong><form method='post' action='" + endpoint + "'><input type='hidden' name='action' value='confirm'><input type='hidden' name='id' value='" + job.id + "'><input type='hidden' name='token' value='" + job.approvalSecret + "'><button name='decision' value='approve'>确认登录</button><button class='cancel' name='decision' value='cancel'>取消登录</button></form>";
    return html("确认电脑端登录", "请核对电脑屏幕上的六位配对码，仅在自己正在使用的电脑上确认登录。", form);
  }

  return json({ error: "请刷新登录页面后使用新版微信扫码登录。" }, 409);
}

export async function POST(request: Request) {
  if ((request.headers.get("content-type") || "").startsWith("application/x-www-form-urlencoded")) {
    if (request.headers.get("origin") && !sameOrigin(request)) return expiredPage();
    const form = await request.formData().catch(() => null);
    const job = findJob(form?.get("id"));
    if (!job || job.status !== "scanned" || form?.get("action") !== "confirm" ||
        !equal(job.approvalSecret, secretFor(approvalCookie, job.id)) ||
        !equal(job.approvalSecret, typeof form.get("token") === "string" ? String(form.get("token")) : undefined)) return expiredPage();
    const decision = form.get("decision");
    if (decision !== "approve" && decision !== "cancel") return expiredPage();
    job.status = decision === "approve" ? "approved" : "cancelled";
    if (decision === "cancel") job.openid = undefined;
    job.approvalSecret = undefined;
    const response = decision === "approve"
      ? html("已确认登录", "请返回电脑，页面将自动进入小宣资料库。")
      : html("已取消登录", "可关闭当前页面。");
    setCookie(response, approvalCookie, "", 0);
    return response;
  }

  if (!sameOrigin(request)) return json({ error: "登录请求来源无效。" }, 403);
  const body = await request.json().catch(() => null);
  if (!body) return json({ error: "请求无效。" }, 400);
  if (body.action === "start") {
    if (body.agreementAccepted !== true) return json({ error: "请先阅读并同意用户服务协议和隐私政策。" }, 400);
    try { return await start(request, body.returnTo); }
    catch { return json({ error: "二维码生成失败，请重试。" }, 500); }
  }
  const job = findJob(body.id);
  if (!job || !equal(job.desktopSecret, secretFor(desktopCookie, job.id))) {
    return json({ status: "expired" });
  }
  if (body.action === "poll") return poll(job);
  if (body.action === "cancel") {
    if (job.status === "claiming" || job.status === "completed") return poll(job);
    jobs.delete(job.id);
    const response = json({ status: "cancelled" });
    setCookie(response, desktopCookie, "", 0);
    return response;
  }
  return json({ error: "请求无效。" }, 400);
}

import { NextResponse } from "next/server";
import { download } from "@/lib/material-download-response";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request, { params }: { params: { id: string } }) {
  const query = new URL(request.url).searchParams;
  const ticket = query.get("ticket");
  if (ticket !== null && query.get("handoff") === "1") {
    const inWechat = /MicroMessenger/i.test(request.headers.get("user-agent") || "");
    return download(params.id, { ticket, handoff: inWechat ? "wechat" : "browser" });
  }
  return download(params.id, { ticket, attachment: ticket !== null || query.get("attachment") === "1" });
}

export async function POST(request: Request, { params }: { params: { id: string } }) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return NextResponse.json({ error: "请求格式无效。" }, { status: 415 });
  const body = await request.json().catch(() => null);
  if (body?.browserLink === true) return download(params.id, { browserLink: true });
  if (body?.redeem !== true) return NextResponse.json({ error: "请先确认使用下载机会。" }, { status: 400 });
  return download(params.id, { redeem: true, unlockOnly: body.unlockOnly === true });
}

import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireAdmin, withAuthCookies } from "@/lib/admin-auth";
import { candidate, productionDb, stageFile } from "@/lib/production/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;
  try {
    const db = productionDb(), item = await candidate(db, params.id);
    const form = await request.formData(), file = form.get("file");
    if (item.revision !== Number(form.get("revision"))) throw new Error("资料已变化，请刷新后上传");
    if (!(file instanceof File)) throw new Error("请选择文件");
    return withAuthCookies(check.session, NextResponse.json({ item: await stageFile(db, item, file, check.session.user.id) }));
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "上传失败" }, { status: 400 }); }
}
export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;
  try {
    const item = await candidate(productionDb(), params.id);
    if (!item.staged_file || !/^[0-9a-f-]{36}\.(docx?|xlsx?|pdf|pptx?)$/i.test(item.staged_file.path)) throw new Error("暂存文件不存在");
    const file = await readFile(path.join(process.cwd(), "data", "production-staging", item.staged_file.path));
    return withAuthCookies(check.session, new NextResponse(new Uint8Array(file), { headers: {
      "Content-Type": "application/octet-stream", "Content-Disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(item.staged_file.name).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16)),
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"
    } }));
  } catch { return NextResponse.json({ error: "暂存文件不存在" }, { status: 404 }); }
}

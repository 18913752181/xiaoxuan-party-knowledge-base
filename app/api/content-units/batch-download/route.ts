import { readFile, stat } from "fs/promises";
import path from "path";
import JSZip from "jszip";
import { NextResponse } from "next/server";
import { getServerSession, applyAuthCookies } from "@/lib/server-auth";
import { annualMembershipRequired, getMaterialEntitlement } from "@/lib/material-access";
import { getContentUnitDownloadFilePath, updateContentUnitCounter } from "@/lib/content-units";

import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isMaterialPurchaseOrder } from "@/lib/material-purchase";
import { materialBundleName } from "@/lib/material-bundles";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return download(request, true);
}

export async function POST(request: Request) {
  return download(request, false);
}

async function download(request: Request, purchased: boolean) {
  const session = await getServerSession();
  const finish = (response: NextResponse) => {
    response.headers.set("Cache-Control", "private, no-store");
    if (session?.refreshedTokens) applyAuthCookies(response, session.refreshedTokens);
    return response;
  };
  const error = (message: string, status: number, code?: string) => finish(NextResponse.json({ error: message, code }, { status }));
  if (!session) return error("请先登录后下载。", 401);
  try {
    let nameOfZip = "materials.zip";
    let body;
    if (purchased) {
      const order = new URL(request.url).searchParams.get("order");
      if (!isMaterialPurchaseOrder(order)) return error("订单无效。", 400);
      const result = await getSupabaseAdmin().from("material_purchase_orders")
        .select("bundle_slugs,amount_total").eq("user_id", session.user.id)
        .eq("out_trade_no", order).eq("status", "paid").maybeSingle();
      if (result.error) throw result.error;
      const name = materialBundleName(result.data?.amount_total);
      if (!name || !result.data?.bundle_slugs?.length) return error("没有此资料包的下载权限。", 403);
      body = { slugs: result.data.bundle_slugs };
      nameOfZip = name + ".zip";
    } else {
      const entitlement = await getMaterialEntitlement(session.user.id);
      if (!entitlement.canDownload) return error(annualMembershipRequired.error, 403, annualMembershipRequired.code);
      body = await request.json().catch(() => ({}));
    }
    if (!Array.isArray(body.slugs) || !body.slugs.length || (!purchased && body.slugs.length > 50) || body.slugs.some((slug: unknown) => typeof slug !== "string" || !slug || slug.length > 500)) {
      return error("请每次选择 1 至 50 份资料。", 400);
    }
    const slugs = Array.from(new Set<string>(body.slugs.map((slug: string) => slug.replace(/^content-/, ""))));
    const files: Array<{ path: string; name: string; buffer?: Buffer }> = [];
    const used = new Set<string>();
    let size = 0;
    for (const slug of slugs) {
      const file = await getContentUnitDownloadFilePath(slug);
      if (!file) return error("所选资料中有文件已移除或尚未上传，请刷新列表后重试。", 404);
      size += (await stat(file.path)).size;
      if (size > 100 * 1024 * 1024) return error("本次资料总大小超过 100 MB，请分批下载。", 413);
      const original = (file.file?.originalName || `${file.title}${path.extname(file.path)}`).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-");
      if (original === "." || original === "..") return error("文件名无效。", 409);
      let name = original;
      let index = 2;
      const ext = path.extname(original);
      while (used.has(name)) name = `${original.slice(0, original.length - ext.length)} (${index++})${ext}`;
      used.add(name);
      files.push({ path: file.path, name });
    }
    await Promise.all(files.map(async (file) => { file.buffer = await readFile(file.path); }));
    const zip = new JSZip();
    for (const file of files) zip.file(file.name, file.buffer!);
    const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 3 } });
    await Promise.all(slugs.map((slug) => updateContentUnitCounter(slug, "downloadCount", 1).catch(() => {})));
    return finish(new NextResponse(new Uint8Array(buffer), { headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": "attachment; filename=materials.zip; filename*=UTF-8''" + encodeURIComponent(nameOfZip)
    } }));
  } catch {
    return error("资料打包或权限核验暂时失败，请稍后重试。", 503);
  }
}

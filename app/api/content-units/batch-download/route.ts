import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { readFile, stat } from "fs/promises";
import path from "path";
import JSZip from "jszip";
import { NextResponse } from "next/server";
import { getServerSession, applyAuthCookies } from "@/lib/server-auth";
import { annualMembershipRequired, getMaterialEntitlement } from "@/lib/material-access";
import { getContentUnitDownloadFilePath, updateContentUnitCounter } from "@/lib/content-units";

import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isMaterialPurchaseOrder } from "@/lib/material-purchase";
import { availableBundleSlugs, getMaterialBundle, materialBundleName } from "@/lib/material-bundles";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return download(request, true);
}

export async function POST(request: Request) {
  return download(request, false);
}

async function download(request: Request, bundleRequest: boolean) {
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
    const params = new URL(request.url).searchParams;
    const order = params.get("order");
    if (bundleRequest && order !== null) {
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
      if (bundleRequest) {
        const slug = params.get("slug");
        if (!slug || slug.length > 255) return error("缺少资料编号。", 400);
        const bundle = await getMaterialBundle(slug);
        if (!bundle?.live) return error("没有找到对应的资料包。", 404);
        const slugs = await availableBundleSlugs(bundle);
        if (!slugs.includes(slug)) return error("当前资料已下架。", 404);
        body = { slugs };
        nameOfZip = bundle.name + ".zip";
      } else {
        body = await request.json().catch(() => ({}));
      }
    }
    if (!Array.isArray(body.slugs) || !body.slugs.length || (!bundleRequest && body.slugs.length > 50) || body.slugs.some((slug: unknown) => typeof slug !== "string" || !slug || slug.length > 500)) {
      return error("请每次选择 1 至 50 份资料。", 400);
    }
    const slugs = Array.from(new Set<string>(body.slugs.map((slug: string) => slug.replace(/^content-/, ""))));
    if (bundleRequest && slugs.length < 2) return error("资料包清单不完整，请联系站长核对。", 409);
    const files: Array<{ path: string; name: string }> = [];
    const used = new Set<string>();
    let size = 0;
    for (const slug of slugs) {
      const file = await getContentUnitDownloadFilePath(slug);
      if (!file) return error("所选资料中有文件已移除或尚未上传，请刷新列表后重试。", 404);
      size += (await stat(file.path)).size;
      if (!bundleRequest && size > 100 * 1024 * 1024) return error("本次资料总大小超过 100 MB，请分批下载。", 413);
      const original = (file.file?.originalName || `${file.title}${path.extname(file.path)}`).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-");
      if (original === "." || original === "..") return error("文件名无效。", 409);
      let name = original;
      let index = 2;
      const ext = path.extname(original);
      while (used.has(name.toLowerCase())) name = `${original.slice(0, original.length - ext.length)} (${index++})${ext}`;
      used.add(name.toLowerCase());
      files.push({ path: file.path, name });
    }
    const headers = {
      "Content-Type": "application/zip",
      "X-Material-Count": String(slugs.length),
      "Content-Disposition": "attachment; filename=materials.zip; filename*=UTF-8''" + encodeURIComponent(nameOfZip)
    };
    const zip = new JSZip();
    const recordDownloads = () => Promise.all(slugs.map(slug =>
      updateContentUnitCounter(slug, "downloadCount", 1).catch(() => {})
    ));

    if (bundleRequest) {
      // JSZip queues all entries up front. Open each file only when its entry starts.
      for (const file of files) {
        const source = Readable.from((async function* () {
          yield* createReadStream(file.path) as unknown as AsyncIterable<Buffer>;
        })(), { objectMode: false });
        zip.file(file.name, source as unknown as NodeJS.ReadableStream);
      }
      const stream = zip.generateNodeStream({
        streamFiles: true,
        compression: "DEFLATE",
        compressionOptions: { level: 3 }
      }) as unknown as Readable;
      stream.once("end", () => { void recordDownloads(); });
      return finish(new NextResponse(Readable.toWeb(stream as unknown as NodeJS.ReadableStream) as ReadableStream<Uint8Array>, {
        headers: { ...headers, "X-Accel-Buffering": "no" }
      }));
    }

    for (const file of files) zip.file(file.name, await readFile(file.path));
    const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 3 } });
    await recordDownloads();
    return finish(new NextResponse(new Uint8Array(buffer), { headers }));
  } catch {
    return error("资料打包或权限核验暂时失败，请稍后重试。", 503);
  }
}

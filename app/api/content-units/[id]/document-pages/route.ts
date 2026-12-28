import { NextResponse } from "next/server";
import { getContentUnitDownloadFilePath } from "@/lib/content-units";
import { getMaterialEntitlement } from "@/lib/material-access";
import { materialDocumentPage, materialDocumentPageCount } from "@/lib/material-document-preview";
import { supportsMaterialPreview } from "@/lib/material-preview";
import { applyAuthCookies, getServerSession } from "@/lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession();
  const finish = (response: NextResponse) => {
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    response.headers.set("X-Content-Type-Options", "nosniff");
    if (session?.refreshedTokens) applyAuthCookies(response, session.refreshedTokens);
    return response;
  };
  if (!session) return finish(NextResponse.json({ error: "请先登录后再预览资料。" }, { status: 401 }));

  try {
    const entitlement = await getMaterialEntitlement(session.user.id);
    if (!entitlement.memberActive || !entitlement.canDownload || entitlement.planCode !== "annual") {
      return finish(NextResponse.json({ error: "全文预览仅向有效年度会员开放。" }, { status: 403 }));
    }
    const rawPage = new URL(request.url).searchParams.get("page");
    const page = rawPage === null ? null : Number(rawPage);
    if (page !== null && (!/^\d{1,4}$/.test(rawPage!) || !Number.isInteger(page) || page < 1 || page > 1000)) {
      return finish(NextResponse.json({ error: "预览页码无效。" }, { status: 400 }));
    }
    const file = await getContentUnitDownloadFilePath(params.id.replace(/^content-/, ""));
    if (!file || !supportsMaterialPreview(file.path)) {
      return finish(NextResponse.json({ error: "该资料暂不支持全文预览。" }, { status: 404 }));
    }
    if (page === null) {
      const pages = await materialDocumentPageCount(file.path);
      return finish(NextResponse.json({ pages }));
    }
    const image = await materialDocumentPage(file.path, page);
    return finish(new NextResponse(new Uint8Array(image), { headers: {
      "Content-Type": "image/png",
      "Content-Length": String(image.byteLength)
    } }));
  } catch (error) {
    console.error("Mobile material page preview failed", error instanceof Error ? error.message : "Unknown error");
    return finish(NextResponse.json({ error: "页面预览暂时不可用，请稍后重试。" }, { status: 503 }));
  }
}

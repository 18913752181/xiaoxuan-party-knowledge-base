import { NextResponse } from "next/server";
import path from "node:path";
import { getContentUnitDownloadFilePath } from "@/lib/content-units";
import { getMaterialEntitlement } from "@/lib/material-access";
import { materialDocumentPreview } from "@/lib/material-document-preview";
import { supportsMaterialPreview } from "@/lib/material-preview";
import { applyAuthCookies, getServerSession } from "@/lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function previewFileName(sourceName: string) {
  const base = sourceName.replace(/\.[^.]+$/, "").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-") || "material";
  return encodeURIComponent(base + ".pdf").replace(/['()*]/g, (character) => "%" + character.charCodeAt(0).toString(16).toUpperCase());
}

export async function GET(_request: Request, { params }: { params: { id: string } }) {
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
    const file = await getContentUnitDownloadFilePath(params.id.replace(/^content-/, ""));
    if (!file || !supportsMaterialPreview(file.path)) {
      return finish(NextResponse.json({ error: "该资料暂不支持全文预览。" }, { status: 404 }));
    }
    const pdf = await materialDocumentPreview(file.path);
    const sourceName = file.file?.originalName || (file.title + path.extname(file.path));
    return finish(new NextResponse(new Uint8Array(pdf), { headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.byteLength),
      "Content-Disposition": `inline; filename="material.pdf"; filename*=UTF-8''${previewFileName(sourceName)}`,
      "X-Frame-Options": "SAMEORIGIN"
    } }));
  } catch (error) {
    console.error("Annual material preview failed", error instanceof Error ? error.message : "Unknown error");
    return finish(NextResponse.json({ error: "全文预览暂时不可用，请稍后重试。" }, { status: 503 }));
  }
}

import { resolveMiniLibraryIdentity } from "@/lib/miniprogram-library-auth";
import { download } from "@/lib/material-download-response";
import { getContentUnitBySlug } from "@/lib/content-units";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const json = (error: string, status: number) => Response.json({error}, {status, headers: {"Cache-Control":"private, no-store"}});
async function serve(req: Request, redeem: boolean) {
  const auth = await resolveMiniLibraryIdentity(req);
  if (!auth.ok) return json(auth.error, auth.status);
  const slug = new URL(req.url).searchParams.get("slug") || "";
  const unit = slug && await getContentUnitBySlug(slug);
  if (!unit || unit.meta.status !== "published" || unit.meta.hidden) return json("资料不存在或已下架。", 404);
  return download(slug, {verifiedMiniUserId: auth.identity.userId, redeem, unlockOnly: redeem});
}
export function GET(req: Request) { return serve(req, false); }
export async function POST(req: Request) {
  if (!req.headers.get("content-type")?.startsWith("application/json") || (await req.json().catch(() => null))?.redeem !== true) return json("请先确认使用下载机会。", 400);
  return serve(req, true);
}

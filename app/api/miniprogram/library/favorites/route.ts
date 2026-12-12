import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { updateContentUnitCounter, getContentUnitBySlug } from "@/lib/content-units";
import { resolveMiniLibraryIdentity } from "@/lib/miniprogram-library-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "Cache-Control": "private, no-store, max-age=0" }
});

export async function GET(request: Request) {
  const auth = await resolveMiniLibraryIdentity(request);
  if (!auth.ok) return json({ error: auth.error, needsBinding: auth.needsBinding || false }, auth.status);
  const { data, error } = await getSupabaseAdmin().from("favorites")
    .select("id,user_id,article_slug,title,category,created_at")
    .eq("user_id", auth.identity.userId)
    .order("created_at", { ascending: false });
  if (error) return json({ error: "收藏列表暂时无法读取。" }, 503);
  return json({ rows: data || [] });
}

export async function POST(request: Request) {
  const auth = await resolveMiniLibraryIdentity(request);
  if (!auth.ok) return json({ error: auth.error, needsBinding: auth.needsBinding || false }, auth.status);

  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const slug = typeof body.articleSlug === "string" ? body.articleSlug.trim() : "";
  if (!slug) return json({ error: "缺少资料编号。" }, 400);
  const material = await getContentUnitBySlug(slug);
  if (!material || material.meta.status !== "published") return json({ error: "资料不存在或已下架。" }, 404);

  const admin = getSupabaseAdmin();
  const { data: existing, error: findError } = await admin.from("favorites")
    .select("id")
    .eq("user_id", auth.identity.userId)
    .eq("article_slug", slug)
    .maybeSingle();
  if (findError) return json({ error: "收藏状态暂时无法读取。" }, 503);

  if (existing) {
    const { error } = await admin.from("favorites").delete()
      .eq("id", existing.id).eq("user_id", auth.identity.userId);
    if (error) return json({ error: "取消收藏失败，请稍后重试。" }, 503);
    await updateContentUnitCounter(slug, "favoriteCount", -1).catch(() => null);
    return json({ ok: true, favorited: false });
  }

  const { error } = await admin.from("favorites").insert({
    user_id: auth.identity.userId,
    article_slug: slug,
    title: material.meta.title,
    category: material.meta.topic || material.meta.category
  });
  if (error) return json({ error: "收藏失败，请稍后重试。" }, 503);
  await updateContentUnitCounter(slug, "favoriteCount", 1).catch(() => null);
  return json({ ok: true, favorited: true });
}

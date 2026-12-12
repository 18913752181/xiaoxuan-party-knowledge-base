import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { resolveMiniLibraryIdentity } from "@/lib/miniprogram-library-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await resolveMiniLibraryIdentity(request);
  if (!auth.ok) {
    return Response.json({ error: auth.error, needsBinding: auth.needsBinding || false }, {
      status: auth.status,
      headers: { "Cache-Control": "private, no-store, max-age=0" }
    });
  }

  const { data, error } = await getSupabaseAdmin().from("downloads")
    .select("id,user_id,article_slug,title,category,file_type,created_at")
    .eq("user_id", auth.identity.userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    if (error.message.toLowerCase().includes("downloads")) {
      return Response.json({ rows: [] }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
    }
    return Response.json({ error: "下载记录暂时无法读取。" }, {
      status: 503,
      headers: { "Cache-Control": "private, no-store, max-age=0" }
    });
  }
  return Response.json({ rows: data || [] }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
}

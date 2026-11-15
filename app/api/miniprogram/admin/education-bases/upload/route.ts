import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { requireMiniProgramAdmin } from "@/lib/miniprogram-admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_TYPES = new Set(["image/png", "image/webp", "image/jpeg"]);
const MAX_BYTES = 6 * 1024 * 1024;

export async function POST(request: Request) {
  const auth = await requireMiniProgramAdmin(request);
  if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });
  try {
    const form = await request.formData();
    const file = form.get("file");
    const baseId = Number(form.get("baseId"));
    if (!Number.isInteger(baseId) || baseId <= 0) return Response.json({ error: "基地编号无效。" }, { status: 400 });
    if (!(file instanceof File)) return Response.json({ error: "请选择图片文件。" }, { status: 400 });
    if (!ALLOWED_TYPES.has(file.type)) return Response.json({ error: "仅支持 PNG、WebP 或 JPEG。" }, { status: 400 });
    if (file.size > MAX_BYTES) return Response.json({ error: "图片不能超过 6MB。" }, { status: 400 });

    const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const storagePath = `${baseId}/${Date.now()}-${crypto.randomUUID()}.${extension}`;
    const { error } = await getSupabaseAdmin().storage.from("education-base-images").upload(storagePath, new Uint8Array(await file.arrayBuffer()), {
      contentType: file.type, cacheControl: "31536000", upsert: false
    });
    if (error) throw error;
    const encodedPath = storagePath.split("/").map(encodeURIComponent).join("/");
    return Response.json({ imageUrl: `/api/education-base-images/${encodedPath}`, storagePath }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[mini-admin] education base image upload failed", error);
    return Response.json({ error: "图片上传失败，请稍后重试。" }, { status: 500 });
  }
}

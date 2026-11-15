import { revalidatePath } from "next/cache";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { EDUCATION_BASE_SELECT, normalizeEducationBaseInput, type EducationBaseRow } from "@/lib/education-bases";
import { bindMiniProgramAdmin, requireMiniProgramAdmin } from "@/lib/miniprogram-admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store, max-age=0" } });
const EDITABLE_FIELDS = [
  "intro", "contact", "source_url", "address", "opening_info", "reservation_info",
  "has_guided_tour", "guide_fee", "guide_service_note", "guide_source_url", "guide_verified_at",
  "image_url", "image_storage_path", "image_alt", "image_source_url", "image_rights_status", "is_published"
] as const;

export async function GET(request: Request) {
  const auth = await requireMiniProgramAdmin(request);
  if (!auth.ok) return json({ error: auth.error, needsBinding: auth.needsBinding || false }, auth.status);
  try {
    const { data, error } = await getSupabaseAdmin()
      .from("education_bases")
      .select(EDUCATION_BASE_SELECT)
      .order("city", { ascending: true })
      .order("district", { ascending: true })
      .order("name", { ascending: true });
    if (error) throw error;
    return json({ bases: data || [] });
  } catch (error) {
    console.error("[mini-admin] education base list failed", error);
    return json({ error: "基地资料暂时无法读取。" }, 500);
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const result = await bindMiniProgramAdmin(request, body.email, body.token);
  return result.ok ? json({ ok: true }) : json({ error: result.error }, result.status);
}

export async function PUT(request: Request) {
  const auth = await requireMiniProgramAdmin(request);
  if (!auth.ok) return json({ error: auth.error, needsBinding: auth.needsBinding || false }, auth.status);
  try {
    const body = await request.json() as Record<string, unknown>;
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) return json({ error: "基地编号无效。" }, 400);

    const admin = getSupabaseAdmin();
    const { data: current, error: readError } = await admin.from("education_bases").select(EDUCATION_BASE_SELECT).eq("id", id).single();
    if (readError) throw readError;
    const input: Record<string, unknown> = { ...current };
    for (const field of EDITABLE_FIELDS) if (Object.prototype.hasOwnProperty.call(body, field)) input[field] = body[field];
    const normalized = normalizeEducationBaseInput(input, current as EducationBaseRow);
    // Preserve the distinction between an omitted field (keep the stored value)
    // and an explicitly cleared textarea (allow the administrator to remove stale copy).
    if (typeof body.intro === "string") normalized.intro = body.intro.trim().slice(0, 1000);
    if (typeof body.contact === "string") normalized.contact = body.contact.trim() || "联系信息待核实";
    const { data, error } = await admin.from("education_bases").update(normalized).eq("id", id).select(EDUCATION_BASE_SELECT).single();
    if (error) throw error;
    revalidatePath("/api/education-bases");
    return json({ item: data });
  } catch (error) {
    console.error("[mini-admin] education base update failed", error);
    const message = error instanceof Error ? error.message : "基地资料保存失败。";
    return json({ error: message.includes("不能为空") || message.includes("经度") || message.includes("纬度") ? message : "保存失败，请检查资料后重试。" }, 400);
  }
}

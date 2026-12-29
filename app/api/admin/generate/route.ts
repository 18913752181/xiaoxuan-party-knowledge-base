import { cleanMaterialTitle } from "@/lib/material-title";
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createContentUnit, fileTypeFromName, getContentUnitBySlug, type GenerateInput } from "@/lib/content-units";
import { listTopics } from "@/lib/topics";
import { requireAdmin, withAuthCookies } from "@/lib/admin-auth";
import { candidate, productionDb } from "@/lib/production/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const allowedExtensions = [".doc", ".docx", ".xls", ".xlsx", ".pdf", ".ppt", ".pptx"];

const splitList = (value: FormDataEntryValue | null) =>
  String(value || "")
    .split(/[,，、\n]/)
    .map((item) => item.trim())
    .filter(Boolean);

async function fileToBuffer(file: File) {
  return Buffer.from(await file.arrayBuffer());
}

export async function POST(request: Request) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;

  const formData = await request.formData();
  const title = cleanMaterialTitle(String(formData.get("title") || ""));
  const topic = String(formData.get("topic") || "").trim();
  const category = String(formData.get("category") || topic || "").trim();
  const file = formData.get("file");
  const draftId = String(formData.get("productionDraftId") || "");

  if (!title || !topic || !category) {
    return NextResponse.json({ error: "标题、专题和分类不能为空。" }, { status: 400 });
  }

  const allowedTopics = await listTopics();
  if (!allowedTopics.includes(topic) && !allowedTopics.includes(category)) {
    return NextResponse.json({ error: "专题不在允许范围内，请先在专题管理中新增该专题。" }, { status: 400 });
  }

  if (!draftId && (!(file instanceof File) || file.size === 0)) {
    return NextResponse.json({ error: "请先上传资料文件。" }, { status: 400 });
  }

  if (file instanceof File && !allowedExtensions.includes(path.extname(file.name).toLowerCase())) {
    return NextResponse.json({ error: "仅支持 Word、Excel、PDF、PPT 文件。" }, { status: 400 });
  }

  const input: GenerateInput = {
    title,
    topic,
    folderPath: String(formData.get("folderPath") || "").trim(),
    category: topic || category,
    stage: String(formData.get("stage") || "").trim(),
    tags: splitList(formData.get("tags")),
    summary: String(formData.get("summary") || "").trim(),
    isVip: formData.get("isVip") === "true",
    status: String(formData.get("status") || "published") as "draft" | "published" | "hidden",
    introduction: String(formData.get("introduction") || "").trim(),
    policyBasis: String(formData.get("policyBasis") || "").trim(),
    scenarios: String(formData.get("scenarios") || "").trim(),
    process: String(formData.get("process") || "").trim(),
    notices: String(formData.get("notices") || "").trim(),
    faq: String(formData.get("faq") || "").trim(),
    downloadNote: String(formData.get("downloadNote") || "").trim(),
    note: String(formData.get("note") || "").trim(),
    organizationLevels: splitList(formData.get("organizationLevels")),
    workSections: splitList(formData.get("workSections")),
    workItems: splitList(formData.get("workItems")),
    previous: splitList(formData.get("previous")),
    next: splitList(formData.get("next")),
    related: splitList(formData.get("related")),
    recommended: splitList(formData.get("recommended")),
    seoTitle: String(formData.get("seoTitle") || "").trim(),
    seoDescription: String(formData.get("seoDescription") || "").trim(),
    seoKeywords: splitList(formData.get("seoKeywords")),
    file: file instanceof File && file.size > 0 ? {
      name: file.name,
      buffer: await fileToBuffer(file),
      fileType: fileTypeFromName(file.name),
      fileSize: file.size
    } : undefined
  };

  try {
    const unit = draftId
      ? await uploadPreparedDraft(draftId, Number(formData.get("productionRevision")), check.session.user.id, input)
      : await createContentUnit(input);
    revalidatePath("/library");
    revalidatePath("/library/materials");
    return withAuthCookies(check.session, NextResponse.json({ ok: true, slug: unit.slug, path: unit.dir, meta: unit.meta }));
  } catch (error) {
    return withAuthCookies(check.session, NextResponse.json({ error: error instanceof Error ? error.message : "上传失败，请重试。" }, { status: 400 }));
  }
}

async function uploadPreparedDraft(id: string, revision: number, actor: string, input: GenerateInput) {
  const db = productionDb();
  const item = await candidate(db, id);
  if (item.source_id !== "xiaoxuan-manual-files" || item.line !== "material" || !item.staged_file) {
    throw new Error("找不到待上传资料。");
  }
  const slug = "production-" + item.id;
  const existing = await getContentUnitBySlug(slug, { includeHidden: true });
  const matchesExisting = existing?.meta.status === "published" && existing.meta.source === item.url;
  const now = new Date().toISOString();
  const finish = (token: string) => db.update("production_candidates", { id: "eq." + item.id, status: "eq.publishing", publish_token: "eq." + token }, {
    status: "published", material_slug: slug, publish_token: null, updated_at: now,
    reviewer_id: actor, reviewed_at: now, reviewed_revision: item.revision
  });
  if (matchesExisting && item.status === "published") return existing;
  if (matchesExisting && item.status === "publishing" && item.publish_token) {
    await finish(item.publish_token);
    return existing;
  }
  if (existing || item.revision !== revision) throw new Error("待上传资料已变化，请刷新后核对。");
  const staleBefore = new Date(Date.now() - 5 * 60_000).toISOString();
  if (item.status !== "pending" && item.status !== "publishing") throw new Error("该资料不在待上传列表中。");
  const staged = item.staged_file;
  if (!input.file) {
    if (!/^[0-9a-f-]{36}\.(docx?|xlsx?|pdf|pptx?)$/i.test(staged.path)) throw new Error("待审附件无效。");
    const buffer = await readFile(path.join(process.cwd(), "data", "production-staging", staged.path));
    if (createHash("sha256").update(buffer).digest("hex") !== staged.sha256) throw new Error("待审附件已变化，请重新核对。");
    input.file = { name: staged.name, buffer, fileSize: buffer.length, fileType: fileTypeFromName(staged.name) };
  }
  const token = randomUUID();
  const claim = await db.update("production_candidates", {
    id: "eq." + item.id, revision: "eq." + revision, status: "eq." + item.status,
    ...(item.status === "publishing" ? { publish_started_at: "lt." + staleBefore } : {})
  }, { status: "publishing", publish_token: token, publish_started_at: now, updated_at: now });
  if (!claim.length) throw new Error("资料正在上传或状态已变化，请刷新核对。");
  try {
    const unit = await createContentUnit({ ...input, productionId: item.id, source: item.url, status: "published" });
    if (!(await finish(token)).length) throw new Error("资料已创建，请重新确认上传结果。");
    return unit;
  } catch (error) {
    const saved = await getContentUnitBySlug(slug, { includeHidden: true }).catch(() => undefined);
    if (saved === null) await db.update("production_candidates", { id: "eq." + item.id, publish_token: "eq." + token }, {
      status: "pending", publish_token: null, publish_started_at: null
    }).catch(() => {});
    throw error;
  }
}

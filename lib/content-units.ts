import { cleanMaterialTitle } from "@/lib/material-title";
import path from "path";
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "fs/promises";
import { randomUUID } from "crypto";
import { existsSync } from "fs";
import { beijingMonthRange } from "@/lib/beijing-month";
import type { Material } from "@/lib/types";

export const knowledgeCategories = ["发展党员", "换届选举", "三会一课", "组织生活会", "第一议题", "中心组学习", "支部建设", "主题党日", "党课课件"];

export const topicOptions = ["发展党员", "民主生活会", "三会一课", "第一议题", "中心组学习", "换届选举", "主题党日", "党课课件"];

export type RelatedMap = {
  previous: string[];
  next: string[];
  related: string[];
  sameTopic: string[];
  recommended: string[];
};

export type NetworkMap = {
  nodeTitle: string;
  topic: string;
  stage: string;
  keywords: string[];
  linkedNodes: Array<{ title: string; relation: string }>;
};

export type MaterialFile = {
  originalName: string;
  storedName: string;
  fileType: string;
  fileSize: number;
  fileSizeText: string;
  downloadPath: string;
  uploadedAt: string;
};

export type GenerateInput = {
  productionId?: string;
  title: string;
  category: string;
  topic?: string;
  folderPath?: string;
  stage?: string;
  tags?: string[];
  summary?: string;
  status?: "draft" | "published" | "hidden";
  isVip?: boolean;
  pointsCost?: number;
  introduction?: string;
  policyBasis?: string;
  scenarios?: string;
  process?: string;
  notices?: string;
  faq?: string;
  downloadNote?: string;
  note?: string;
  previous?: string[];
  next?: string[];
  related?: string[];
  sameTopic?: string[];
  recommended?: string[];
  seoTitle?: string;
  seoDescription?: string;
  seoKeywords?: string[];
  file?: {
    name: string;
    buffer: Buffer;
    fileType: string;
    fileSize: number;
  };
  content?: string;
  author?: string;
  source?: string;
  organizationLevels?: string[];
  workSections?: string[];
  workItems?: string[];
};

export type ContentUnitMeta = {
  title: string;
  slug: string;
  category: string;
  topic: string;
  folderPath?: string;
  stage: string;
  status: "draft" | "published" | "hidden";
  author: string;
  source: string;
  isVip: boolean;
  pointsCost: number;
  downloadable: boolean;
  relatedArticles: string[];
  updatedAt: string;
  createdAt: string;
  downloadCount: number;
  monthlyDownloads?: { start: string; count: number };
  favoriteCount: number;
  fileType: string;
  tags: string[];
  summary: string;
  organizationLevels: string[];
  workSections: string[];
  workItems: string[];
  sortOrder?: number;
  recommended?: boolean;
  hidden?: boolean;
};

export type ContentUnit = {
  slug: string;
  dir: string;
  meta: ContentUnitMeta;
  introduction: string;
  article: string;
  summary: string;
  policyBasis: string;
  scenarios: string;
  process: string;
  notices: string;
  faq: string;
  downloadNote: string;
  note: string;
  legalBasis: string;
  knowledgePoints: string;
  relatedMap: RelatedMap;
  network: NetworkMap;
  seo: { seoTitle: string; seoDescription: string; seoKeywords: string[] };
  files: MaterialFile[];
  tags: string[];
  hasTemplate: boolean;
};

type ListOptions = { includeHidden?: boolean };

const contentRoot = path.join(process.cwd(), "content");
const fallback = "待补充";

const emptyRelated = (): RelatedMap => ({ previous: [], next: [], related: [], sameTopic: [], recommended: [] });

const ensureContentRoot = async () => mkdir(contentRoot, { recursive: true });

const safeFileName = (value: string) => value.replace(/[<>:"/\\|?*\x00-\x1F]/g, "").trim() || "未分类";

const readText = async (filePath: string, defaultValue = "") => {
  try {
    return await readFile(filePath, "utf8");
  } catch {
    return defaultValue;
  }
};

const readJson = async <T>(filePath: string, defaultValue: T) => {
  try {
    return JSON.parse(await readFile(filePath, "utf8")) as T;
  } catch {
    return defaultValue;
  }
};

const writeJson = async (filePath: string, value: unknown) => {
  const temporary = `${filePath}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
    for (let attempt = 0; ; attempt++) {
      try { await rename(temporary, filePath); break; }
      catch (error) {
        // Windows can briefly hold a read handle. Never fall back to truncating
        // the destination, which would expose partial JSON to other readers.
        const code = (error as NodeJS.ErrnoException).code;
        if (attempt >= 6 || !["EPERM", "EBUSY", "EACCES"].includes(code || "")) throw error;
        await new Promise((resolve) => setTimeout(resolve, 5 * 2 ** attempt));
      }
    }
  } finally {
    await rm(temporary, { force: true }).catch(() => {});
  }
};

// The web server shares one content volume. Serialize read/modify/write for
// each unit so counters cannot overwrite an admin edit or saved ordering.
type ContentSnapshot = { expiresAt: number; units: ContentUnit[]; bySlug: Map<string, ContentUnit> };
type ContentIndex = { snapshot?: ContentSnapshot; pending?: Promise<ContentSnapshot>; locations?: { expiresAt: number; bySlug: Map<string, string> } };
const sharedState = globalThis as typeof globalThis & {
  __xiaoxuanContentMutations?: Map<string, Promise<void>>;
  __xiaoxuanContentIndex?: ContentIndex;
};
const mutations = sharedState.__xiaoxuanContentMutations ||= new Map<string, Promise<void>>();
const contentIndex = sharedState.__xiaoxuanContentIndex ||= {};

function invalidateContentIndex(locationsChanged = false) {
  contentIndex.snapshot = undefined;
  contentIndex.pending = undefined;
  if (locationsChanged) contentIndex.locations = undefined;
}
async function mutateUnit<T>(slug: string, action: () => Promise<T>): Promise<T> {
  const previous = mutations.get(slug) || Promise.resolve();
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  mutations.set(slug, pending);
  await previous;
  try { return await action(); }
  finally {
    release();
    if (mutations.get(slug) === pending) mutations.delete(slug);
  }
}

const simpleHash = (value: string) => {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  return hash.toString(36);
};

export function createSlug(title: string) {
  const ascii = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return ascii || `material-${simpleHash(title || Date.now().toString())}`;
}

const createUniqueSlug = async (title: string) => {
  const existing = new Set((await listContentUnits({ includeHidden: true })).map((unit) => unit.slug));
  const date = new Date().toISOString().slice(0, 10);
  const base = `${date}-${createSlug(title)}`;
  let slug = base;
  let counter = 2;
  while (existing.has(slug)) {
    slug = `${base}-${counter}`;
    counter += 1;
  }
  return slug;
};

const collectUnitDirs = async () => {
  await ensureContentRoot();
  const dirs: string[] = [];
  const categories = await readdir(contentRoot, { withFileTypes: true });
  for (const categoryEntry of categories) {
    if (!categoryEntry.isDirectory()) continue;
    const categoryPath = path.join(contentRoot, categoryEntry.name);
    const unitEntries = await readdir(categoryPath, { withFileTypes: true });
    for (const unitEntry of unitEntries) if (unitEntry.isDirectory() && !unitEntry.name.startsWith(".")) dirs.push(path.join(categoryPath, unitEntry.name));
  }
  return dirs;
};

const formatSize = (bytes: number) => {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

export function fileTypeFromName(fileName: string) {
  const ext = fileName.split(".").pop()?.toLowerCase();
  if (ext === "doc" || ext === "docx") return "Word";
  if (ext === "xls" || ext === "xlsx") return "Excel";
  if (ext === "pdf") return "PDF";
  if (ext === "ppt" || ext === "pptx") return "PPT";
  if (ext === "md" || ext === "markdown") return "Markdown";
  return "文件";
}

const storedFileName = (originalName: string) => {
  const ext = path.extname(originalName) || ".bin";
  return `template${ext.toLowerCase()}`;
};

const normalizeList = (value: unknown) => {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  return String(value || "")
    .split(/[,，、\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
};

export const normalizeFolderPath = (value: unknown) =>
  String(value || "")
    .replace(/\\/g, "/")
    .split("/")
    .map((item) => item.trim())
    .filter((item) => item && item !== "." && item !== "..")
    .join("/");

export const normalizeMaterialPointsCost = (value: unknown, fallback = 1) => {
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 && number <= 9999 ? number : fallback;
};

const normalizeMeta = (meta: Partial<ContentUnitMeta>, dir: string): ContentUnitMeta => {
  const slug = meta.slug || path.basename(dir);
  const category = meta.category || path.basename(path.dirname(dir));
  const title = cleanMaterialTitle(meta.title || slug);
  const originalDate = meta.createdAt || (slug.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ? `${slug.slice(0, 10)}T00:00:00.000Z` : "1970-01-01T00:00:00.000Z");
  return {
    title,
    slug,
    category,
    topic: meta.topic || category,
    folderPath: normalizeFolderPath(meta.folderPath),
    stage: meta.stage || "",
    status: meta.status || (meta.hidden ? "hidden" : "published"),
    author: meta.author || "小宣同志",
    source: meta.source || "本地导入",
    isVip: Boolean(meta.isVip),
    pointsCost: normalizeMaterialPointsCost(meta.pointsCost),
    downloadable: Boolean(meta.downloadable),
    relatedArticles: Array.isArray(meta.relatedArticles) ? meta.relatedArticles : [],
    updatedAt: meta.updatedAt || originalDate,
    createdAt: meta.createdAt || meta.updatedAt || originalDate,
    downloadCount: Number(meta.downloadCount || 0),
    monthlyDownloads: meta.monthlyDownloads,
    favoriteCount: Number(meta.favoriteCount || 0),
    fileType: meta.fileType || "知识单元",
    tags: Array.isArray(meta.tags) ? meta.tags : [],
    summary: meta.summary || "",
    organizationLevels: normalizeList(meta.organizationLevels),
    workSections: normalizeList(meta.workSections),
    workItems: normalizeList(meta.workItems),
    sortOrder: Number.isFinite(Number(meta.sortOrder)) ? Number(meta.sortOrder) : undefined,
    recommended: Boolean(meta.recommended),
    hidden: Boolean(meta.hidden || meta.status === "hidden"),
  };
};

const normalizeRelated = (value: unknown): RelatedMap => {
  const data = value && typeof value === "object" ? (value as Partial<RelatedMap>) : {};
  return {
    previous: normalizeList(data.previous),
    next: normalizeList(data.next),
    related: normalizeList(data.related),
    sameTopic: normalizeList(data.sameTopic),
    recommended: normalizeList(data.recommended),
  };
};

const normalizeNetwork = (value: unknown, meta: ContentUnitMeta, related: RelatedMap): NetworkMap => {
  const data = value && typeof value === "object" ? (value as Partial<NetworkMap>) : {};
  return {
    nodeTitle: cleanMaterialTitle(data.nodeTitle || meta.title),
    topic: data.topic || meta.topic,
    stage: data.stage || meta.stage,
    keywords: normalizeList(data.keywords).length ? normalizeList(data.keywords) : meta.tags,
    linkedNodes: Array.isArray(data.linkedNodes)
      ? data.linkedNodes
      : [
          ...related.previous.map((title) => ({ title, relation: "前置节点" })),
          ...related.next.map((title) => ({ title, relation: "后续节点" })),
          ...related.related.map((title) => ({ title, relation: "关联节点" })),
        ],
  };
};

const loadMeta = async (dir: string): Promise<ContentUnitMeta | null> => {
  const metaPath = path.join(dir, "meta.json");
  if (!existsSync(metaPath)) return null;
  const storedMeta = await readJson<Partial<ContentUnitMeta> | null>(metaPath, null);
  if (!storedMeta || typeof storedMeta.title !== "string" || !storedMeta.title.trim()) {
    console.error("Content metadata unreadable; refusing to fabricate a published material", metaPath);
    return null;
  }
  return normalizeMeta(storedMeta, dir);
};

const loadUnit = async (dir: string): Promise<ContentUnit | null> => {
  const meta = await loadMeta(dir);
  if (!meta) return null;
  const tagsFromFile = await readJson<string[]>(path.join(dir, "tags.json"), []);
  const tags = meta.tags.length ? meta.tags : tagsFromFile;
  const relatedMap = normalizeRelated(await readJson<Partial<RelatedMap>>(path.join(dir, "related.json"), emptyRelated()));
  const network = normalizeNetwork(await readJson<Partial<NetworkMap>>(path.join(dir, "network.json"), {}), meta, relatedMap);
  const files = await readJson<MaterialFile[]>(path.join(dir, "files.json"), []);
  const primaryFile = files[0];
  const introduction = await readText(path.join(dir, "introduction.md"), "");
  const summary = meta.summary || (await readText(path.join(dir, "summary.md"), ""));
  const policyBasis = (await readText(path.join(dir, "policy.md"))) || await readText(path.join(dir, "legal_basis.md"), fallback);
  const article = await readText(path.join(dir, "article.md"), introduction || summary || fallback);

  return {
    slug: meta.slug,
    dir,
    meta: {
      ...meta,
      tags,
      fileType: primaryFile?.fileType || meta.fileType,
      downloadable: Boolean(files.length || meta.downloadable || existsSync(path.join(dir, "template.docx"))),
      summary,
    },
    introduction,
    article,
    summary,
    policyBasis,
    scenarios: await readText(path.join(dir, "scenarios.md"), ""),
    process: await readText(path.join(dir, "process.md"), ""),
    notices: await readText(path.join(dir, "notices.md"), ""),
    faq: await readText(path.join(dir, "faq.md"), ""),
    downloadNote: await readText(path.join(dir, "download_note.md"), ""),
    note: await readText(path.join(dir, "note.md"), ""),
    legalBasis: policyBasis,
    knowledgePoints: await readText(path.join(dir, "knowledge_points.md"), ""),
    relatedMap,
    network,
    seo: await readJson(path.join(dir, "seo.json"), { seoTitle: meta.title, seoDescription: summary, seoKeywords: tags }),
    files,
    tags,
    hasTemplate: Boolean(files.length || existsSync(path.join(dir, "template.docx"))),
  };
};

async function readContentSnapshot(): Promise<ContentSnapshot> {
  const dirs = await collectUnitDirs();
  const units = (await Promise.all(dirs.map(loadUnit))).filter(Boolean) as ContentUnit[];
  units.sort((a, b) => {
      const aHasOrder = Number.isFinite(a.meta.sortOrder);
      const bHasOrder = Number.isFinite(b.meta.sortOrder);
      if (aHasOrder && bHasOrder) return Number(a.meta.sortOrder) - Number(b.meta.sortOrder);
      if (aHasOrder !== bHasOrder) return aHasOrder ? 1 : -1;
      return new Date(b.meta.updatedAt).getTime() - new Date(a.meta.updatedAt).getTime();
    });
  const bySlug = new Map<string, ContentUnit>();
  for (const unit of units) if (!bySlug.has(unit.slug)) bySlug.set(unit.slug, unit);
  return { units, bySlug, expiresAt: Date.now() + 5000 };
}

async function getContentSnapshot(): Promise<ContentSnapshot> {
  if (contentIndex.snapshot && contentIndex.snapshot.expiresAt > Date.now()) return contentIndex.snapshot;
  if (contentIndex.pending) return contentIndex.pending;
  const pending = readContentSnapshot().then((snapshot) => {
    // An older scan must not refill the index after a write invalidates it.
    if (contentIndex.pending === pending) {
      contentIndex.snapshot = snapshot;
      contentIndex.locations = {
        expiresAt: snapshot.expiresAt,
        bySlug: new Map(Array.from(snapshot.bySlug, ([slug, unit]) => [slug, unit.dir]))
      };
    }
    return snapshot;
  }).finally(() => {
    if (contentIndex.pending === pending) contentIndex.pending = undefined;
  });
  contentIndex.pending = pending;
  return pending;
}

export async function listContentUnits(options: ListOptions = {}) {
  const { units } = await getContentSnapshot();
  return units.filter((unit) => options.includeHidden || (!unit.meta.hidden && unit.meta.status === "published"));
}

async function findContentDirectory(slug: string) {
  const locations = contentIndex.locations;
  if (locations && locations.expiresAt > Date.now()) return locations.bySlug.get(slug);
  return (await getContentSnapshot()).bySlug.get(slug)?.dir;
}

export async function updateContentUnitOrder(slugs: string[]) {
  const uniqueSlugs = Array.from(new Set(slugs.map((slug) => String(slug || "").trim()).filter(Boolean)));
  if (!uniqueSlugs.length) return [];

  const units = await listContentUnits({ includeHidden: true });
  const unitMap = new Map(units.map((unit) => [unit.slug, unit]));
  const orderedUnits = uniqueSlugs.map((slug) => unitMap.get(slug)).filter(Boolean) as ContentUnit[];

  try {
    for (let index = 0; index < orderedUnits.length; index++) {
      const unit = orderedUnits[index];
      if (unit.meta.sortOrder !== index) {
        const saved = await persistUnitMeta(unit.slug, unit.dir, { sortOrder: index });
        if (!saved) throw new Error("资料已变更，请刷新后重新排序。");
      }
    }
  } finally {
    invalidateContentIndex();
  }

  return listContentUnits({ includeHidden: true });
}

export async function getContentUnitBySlug(slug: string, options: ListOptions = {}) {
  const dir = await findContentDirectory(slug);
  const unit = dir ? await loadUnit(dir) : null;
  if (unit?.slug !== slug) return null;
  if (!unit || (!options.includeHidden && (unit.meta.hidden || unit.meta.status !== "published"))) return null;
  return unit;
}

export async function createContentUnit(input: GenerateInput) {
  const now = new Date().toISOString();
  const title = cleanMaterialTitle(input.title);
  const category = safeFileName(input.category || input.topic || "未分类");
  const topic = input.topic || category;
  const folderPath = normalizeFolderPath(input.folderPath);
  const stage = input.stage || "";
  if (input.productionId && !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(input.productionId)) throw new Error("Invalid production ID.");
  const slug = input.productionId ? "production-" + input.productionId : await createUniqueSlug(title);
  const finalDir = path.join(contentRoot, category, slug);
  if (input.productionId && existsSync(finalDir)) throw new Error("Production draft already exists.");
  const dir = input.productionId ? path.join(contentRoot, category, ".production-" + randomUUID()) : finalDir;
  const summary = input.summary || input.content?.trim().slice(0, 160) || "";
  const relatedMap = normalizeRelated(input);
  const tags = input.tags?.length ? input.tags : [topic, stage, title].filter(Boolean);
  const files: MaterialFile[] = [];

  await mkdir(dir, { recursive: true });
  if (input.file) {
    const storedName = storedFileName(input.file.name);
    await writeFile(path.join(dir, storedName), input.file.buffer);
    files.push({
      originalName: input.file.name,
      storedName,
      fileType: input.file.fileType,
      fileSize: input.file.fileSize,
      fileSizeText: formatSize(input.file.fileSize),
      downloadPath: `/api/content-units/${slug}/download`,
      uploadedAt: now,
    });
  }

  const meta: ContentUnitMeta = {
    title,
    slug,
    category,
    topic,
    folderPath,
    stage,
    status: input.status || "published",
    author: input.author || "小宣同志",
    source: input.source || "后台录入",
    isVip: Boolean(input.isVip),
    pointsCost: normalizeMaterialPointsCost(input.pointsCost),
    downloadable: Boolean(files.length),
    relatedArticles: [...relatedMap.previous, ...relatedMap.next, ...relatedMap.related],
    updatedAt: now,
    createdAt: now,
    downloadCount: 0,
    favoriteCount: 0,
    fileType: files[0]?.fileType || "文件",
    tags,
    summary,
    organizationLevels: normalizeList(input.organizationLevels),
    workSections: normalizeList(input.workSections),
    workItems: normalizeList(input.workItems),
    hidden: input.status === "hidden",
  };

  const network = normalizeNetwork({}, meta, relatedMap);
  const seo = {
    seoTitle: cleanMaterialTitle(input.seoTitle || title),
    seoDescription: input.seoDescription || summary,
    seoKeywords: input.seoKeywords?.length ? input.seoKeywords : tags,
  };

  await writeFile(path.join(dir, "introduction.md"), input.introduction || input.content || fallback, "utf8");
  await writeFile(path.join(dir, "article.md"), input.introduction || input.content || fallback, "utf8");
  await writeFile(path.join(dir, "summary.md"), summary || fallback, "utf8");
  await writeFile(path.join(dir, "policy.md"), input.policyBasis || fallback, "utf8");
  await writeFile(path.join(dir, "legal_basis.md"), input.policyBasis || fallback, "utf8");
  await writeFile(path.join(dir, "scenarios.md"), input.scenarios || fallback, "utf8");
  await writeFile(path.join(dir, "process.md"), input.process || fallback, "utf8");
  await writeFile(path.join(dir, "notices.md"), input.notices || fallback, "utf8");
  await writeFile(path.join(dir, "faq.md"), input.faq || fallback, "utf8");
  await writeFile(path.join(dir, "download_note.md"), input.downloadNote || fallback, "utf8");
  await writeFile(path.join(dir, "note.md"), input.note || fallback, "utf8");
  await writeFile(path.join(dir, "knowledge_points.md"), input.introduction || input.content || fallback, "utf8");
  await writeJson(path.join(dir, "related.json"), relatedMap);
  await writeJson(path.join(dir, "network.json"), network);
  await writeJson(path.join(dir, "seo.json"), seo);
  await writeJson(path.join(dir, "files.json"), files);
  await writeJson(path.join(dir, "tags.json"), tags);
  await writeJson(path.join(dir, "meta.json"), meta);
  if (input.productionId) await rename(dir, finalDir);
  invalidateContentIndex(true);
  return { slug, dir: finalDir, meta };
}

export async function updateContentUnit(slug: string, input: Partial<GenerateInput>) {
  return mutateUnit(slug, async () => {
    const unit = await getContentUnitBySlug(slug, { includeHidden: true });
    if (!unit) return null;
    const now = new Date().toISOString();
    const files = [...unit.files];

    if (input.file) {
      const storedName = storedFileName(input.file.name);
      await writeFile(path.join(unit.dir, storedName), input.file.buffer);
      files.splice(0, files.length, {
        originalName: input.file.name,
        storedName,
        fileType: input.file.fileType,
        fileSize: input.file.fileSize,
        fileSizeText: formatSize(input.file.fileSize),
        downloadPath: `/api/content-units/${slug}/download`,
        uploadedAt: now,
      });
    }

    const relatedMap = normalizeRelated({
      previous: input.previous ?? unit.relatedMap.previous,
      next: input.next ?? unit.relatedMap.next,
      related: input.related ?? unit.relatedMap.related,
      sameTopic: input.sameTopic ?? unit.relatedMap.sameTopic,
      recommended: input.recommended ?? unit.relatedMap.recommended,
    });
    const tags = input.tags?.length ? input.tags : unit.tags;
    const meta: ContentUnitMeta = {
      ...unit.meta,
      title: cleanMaterialTitle(input.title || unit.meta.title),
      category: input.category || unit.meta.category,
      topic: input.topic || unit.meta.topic,
      folderPath: input.folderPath === undefined ? unit.meta.folderPath : normalizeFolderPath(input.folderPath),
      stage: input.stage ?? unit.meta.stage,
      status: input.status || unit.meta.status,
      isVip: typeof input.isVip === "boolean" ? input.isVip : unit.meta.isVip,
      pointsCost: input.pointsCost === undefined ? unit.meta.pointsCost : normalizeMaterialPointsCost(input.pointsCost),
      tags,
      summary: input.summary ?? unit.meta.summary,
      organizationLevels: input.organizationLevels ?? unit.meta.organizationLevels,
      workSections: input.workSections ?? unit.meta.workSections,
      workItems: input.workItems ?? unit.meta.workItems,
      downloadable: Boolean(files.length),
      fileType: files[0]?.fileType || unit.meta.fileType,
      relatedArticles: [...relatedMap.previous, ...relatedMap.next, ...relatedMap.related],
      hidden: input.status === "hidden",
      updatedAt: now,
    };
    const network = normalizeNetwork({}, meta, relatedMap);

    await writeFile(path.join(unit.dir, "introduction.md"), input.introduction ?? unit.introduction, "utf8");
    await writeFile(path.join(unit.dir, "article.md"), input.introduction ?? unit.article, "utf8");
    await writeFile(path.join(unit.dir, "summary.md"), input.summary ?? unit.summary, "utf8");
    await writeFile(path.join(unit.dir, "policy.md"), input.policyBasis ?? unit.policyBasis, "utf8");
    await writeFile(path.join(unit.dir, "legal_basis.md"), input.policyBasis ?? unit.legalBasis, "utf8");
    await writeFile(path.join(unit.dir, "scenarios.md"), input.scenarios ?? unit.scenarios, "utf8");
    await writeFile(path.join(unit.dir, "process.md"), input.process ?? unit.process, "utf8");
    await writeFile(path.join(unit.dir, "notices.md"), input.notices ?? unit.notices, "utf8");
    await writeFile(path.join(unit.dir, "faq.md"), input.faq ?? unit.faq, "utf8");
    await writeFile(path.join(unit.dir, "download_note.md"), input.downloadNote ?? unit.downloadNote, "utf8");
    await writeFile(path.join(unit.dir, "note.md"), input.note ?? unit.note, "utf8");
    await writeJson(path.join(unit.dir, "related.json"), relatedMap);
    await writeJson(path.join(unit.dir, "network.json"), network);
    await writeJson(path.join(unit.dir, "seo.json"), {
      seoTitle: cleanMaterialTitle(input.seoTitle || unit.seo.seoTitle || meta.title),
      seoDescription: input.seoDescription || unit.seo.seoDescription || meta.summary,
      seoKeywords: input.seoKeywords?.length ? input.seoKeywords : unit.seo.seoKeywords || tags,
    });
    await writeJson(path.join(unit.dir, "files.json"), files);
    await writeJson(path.join(unit.dir, "tags.json"), tags);
    await writeJson(path.join(unit.dir, "meta.json"), meta);
    invalidateContentIndex();
    return loadUnit(unit.dir);
  });
}

async function persistUnitMeta(slug: string, dir: string, updates: Partial<ContentUnitMeta>) {
  return mutateUnit(slug, async () => {
    const current = await loadMeta(dir);
    if (!current || current.slug !== slug) return null;
    const meta = normalizeMeta({ ...current, ...updates }, dir);
    await writeJson(path.join(dir, "meta.json"), meta);
    return meta;
  });
}

export async function updateContentUnitMeta(slug: string, updates: Partial<ContentUnitMeta>) {
  const dir = await findContentDirectory(slug);
  if (!dir) return null;
  const meta = await persistUnitMeta(slug, dir, updates);
  invalidateContentIndex(Boolean(updates.slug && updates.slug !== slug));
  return meta;
}

export async function deleteContentUnit(slug: string) {
  const unit = await getContentUnitBySlug(slug, { includeHidden: true });
  if (!unit) return false;
  const resolved = path.resolve(unit.dir);
  if (!resolved.startsWith(path.resolve(contentRoot))) throw new Error("Invalid content unit path.");
  await rm(resolved, { recursive: true, force: true });
  invalidateContentIndex(true);
  return true;
}

export async function getContentUnitDownloadFilePath(slug: string, options: ListOptions = {}) {
  const unit = await getContentUnitBySlug(slug, options);
  if (!unit || (!options.includeHidden && unit.meta.status !== "published")) return null;
  const file = unit.files[0];
  const candidate = file ? path.join(unit.dir, file.storedName) : path.join(unit.dir, "template.docx");
  if (!existsSync(candidate)) return null;
  const fileStat = await stat(candidate);
  return fileStat.isFile() ? { path: candidate, file, title: unit.meta.title } : null;
}

export async function getContentUnitTemplatePath(slug: string) {
  const result = await getContentUnitDownloadFilePath(slug, { includeHidden: true });
  return result?.path ?? null;
}

export async function updateContentUnitCounter(slug: string, type: "download" | "favorite" | "downloadCount" | "favoriteCount", delta = 1) {
  return mutateUnit(slug, async () => {
    const dir = await findContentDirectory(slug);
    if (!dir) return null;
    const current = await loadMeta(dir);
    if (!current || current.slug !== slug) return null;
    const key = type === "download" || type === "downloadCount" ? "downloadCount" : "favoriteCount";
    const nextValue = Math.max(0, Number(current[key] || 0) + delta);
    const meta = { ...current, [key]: nextValue };
    if (key === "downloadCount") {
      const { start, end } = beijingMonthRange();
      const previous = current.monthlyDownloads;
      let count = previous?.start === start ? previous.count : 0;
      if (!previous) {
        const { previousDownloads } = await import("@/lib/monthly-downloads");
        count = (await previousDownloads(start, end, slug)).get(slug) ?? 0;
      }
      meta.monthlyDownloads = { start, count: Math.max(0, count + delta) };
    }
    await writeJson(path.join(dir, "meta.json"), meta);
    invalidateContentIndex();
    return meta;
  });
}

export function contentUnitToMaterial(unit: ContentUnit): Material {
  const file = unit.files[0];
  return {
    id: unit.slug,
    title: unit.meta.title,
    description: unit.meta.summary || unit.summary || unit.introduction,
    category: unit.meta.category,
    topic: unit.meta.topic,
    folderPath: unit.meta.folderPath,
    stage: unit.meta.stage,
    status: unit.meta.status,
    file_type: file?.fileType || unit.meta.fileType || "知识单元",
    file_size: file?.fileSizeText || "",
    file_name: file?.originalName || "",
    uploaded_at: file?.uploadedAt || unit.meta.createdAt,
    updated_at: unit.meta.updatedAt,
    member_only: unit.meta.isVip,
    isVip: unit.meta.isVip,
    downloadable: unit.meta.downloadable,
    download_count: unit.meta.downloadCount,
    favorite_count: unit.meta.favoriteCount,
    file_url: (file || unit.hasTemplate) && unit.meta.status === "published" ? `/api/content-units/${encodeURIComponent(unit.slug)}/download` : "",
    tags: unit.tags,
    organizationLevels: unit.meta.organizationLevels,
    workSections: unit.meta.workSections,
    workItems: unit.meta.workItems,
    sort_order: unit.meta.sortOrder,
    article: unit.article,
    summary: unit.summary,
    introduction: unit.introduction,
    policyBasis: unit.policyBasis,
    scenarios: unit.scenarios,
    process: unit.process,
    notices: unit.notices,
    faq: unit.faq,
    downloadNote: unit.downloadNote,
    note: unit.note,
    legal_basis: unit.legalBasis,
    knowledge_points: unit.knowledgePoints.split(/\r?\n/).map((item) => item.replace(/^[-*]\s*/, "").trim()).filter(Boolean),
    slug: unit.slug,
    source: unit.meta.source,
    author: unit.meta.author,
    relatedArticles: unit.meta.relatedArticles,
    relatedMap: unit.relatedMap,
    network: unit.network,
    seo: unit.seo,
    is_content_unit: true,
  };
}

/** 列表页只需要摘要字段，避免把正文、流程和知识网络序列化进首页 HTML。 */
export function contentUnitToMaterialSummary(unit: ContentUnit): Material {
  const material = contentUnitToMaterial(unit);
  const hasValue = (value: string) => {
    const text = value.trim();
    return Boolean(text && !["待补充", "暂无", "无"].includes(text));
  };
  return {
    id: material.id,
    slug: material.slug,
    title: material.title,
    description: material.description,
    summary: material.summary,
    category: material.category,
    topic: material.topic,
    folderPath: material.folderPath,
    stage: material.stage,
    status: material.status,
    file_type: material.file_type,
    file_size: material.file_size,
    file_name: material.file_name,
    uploaded_at: material.uploaded_at,
    updated_at: material.updated_at,
    member_only: material.member_only,
    isVip: material.isVip,
    downloadable: material.downloadable,
    download_count: material.download_count,
    favorite_count: material.favorite_count,
    file_url: material.file_url,
    tags: material.tags,
    organizationLevels: material.organizationLevels,
    workSections: material.workSections,
    workItems: material.workItems,
    sort_order: material.sort_order,
    introduction: hasValue(unit.introduction) ? "有填写说明" : "",
    downloadNote: hasValue(unit.downloadNote) ? "有填写说明" : "",
    note: hasValue(unit.note) ? "有填写说明" : "",
    is_content_unit: true
  };
}

"use client";

import type { Material } from "@/lib/types";

export type DownloadResult = {
  ok: boolean;
  error?: string;
  needsLogin?: boolean;
  membershipRequired?: boolean;
};

export type BatchDownloadFailure = DownloadResult & {
  material: Material;
};

export type BatchDownloadResult = DownloadResult & {
  ok: boolean;
  downloaded: Material[];
  failures: BatchDownloadFailure[];
  error?: string;
};

export type RecordedDownload = {
  article_slug: string;
  title: string;
  category: string;
  file_type: string;
  downloaded_at: string;
};

const DOWNLOADS_KEY = "xiaoxuan_downloads";

export function isAndroidWechat() {
  return /Android/i.test(navigator.userAgent) && /MicroMessenger/i.test(navigator.userAgent);
}

export function listRecordedDownloads(userId: string) {
  if (typeof window === "undefined" || !userId) return [] as RecordedDownload[];
  try {
    return JSON.parse(window.localStorage.getItem(`${DOWNLOADS_KEY}_${userId}`) || "[]") as RecordedDownload[];
  } catch {
    return [];
  }
}

export async function listServerDownloads(signal?: AbortSignal): Promise<RecordedDownload[]> {
  const response = await fetch("/api/downloads", { cache: "no-store", signal });
  if (!response.ok) throw new Error("下载记录读取失败");
  const data = await response.json();
  if (!Array.isArray(data.rows)) throw new Error("下载记录格式异常");
  return data.rows.map((row: Omit<RecordedDownload, "downloaded_at"> & { created_at: string }) => ({
    article_slug: row.article_slug,
    title: row.title,
    category: row.category,
    file_type: row.file_type,
    downloaded_at: row.created_at
  }));
}

function rememberDownloadLocally(userId: string, material: Material) {
  const articleSlug = material.slug || material.id;
  const current = listRecordedDownloads(userId).filter((item) => item.article_slug !== articleSlug);
  const next: RecordedDownload[] = [{
    article_slug: articleSlug,
    title: material.title,
    category: material.topic || material.category,
    file_type: material.file_type,
    downloaded_at: new Date().toISOString()
  }, ...current].slice(0, 100);
  window.localStorage.setItem(`${DOWNLOADS_KEY}_${userId}`, JSON.stringify(next));
}

export async function rememberDownload(material: Material) {
  try {
    const sessionResponse = await fetch("/api/auth/session", { cache: "no-store" });
    if (!sessionResponse.ok) return;
    const session = await sessionResponse.json();
    const userId = String(session.user?.id || "");
    if (!userId) return;

    // 记录跟随账号保存在服务端，换设备/换浏览器也还在；
    // 服务端不可用时回退到浏览器本地，保证“能看到记录”。
    const articleSlug = material.slug || material.id;
    const response = await fetch("/api/downloads", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        articleSlug,
        title: material.title,
        category: material.topic || material.category,
        fileType: material.file_type
      })
    });
    if (!response.ok) rememberDownloadLocally(userId, material);
  } catch {
    // 下载成功优先，记录失败不影响用户取得文件。
  }
}

function safeFileName(name: string) {
  return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-");
}

function fileNameFromDisposition(disposition: string | null, fallback: string) {
  if (!disposition) return safeFileName(fallback);

  const encodedMatch = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (encodedMatch?.[1]) {
    try {
      return safeFileName(decodeURIComponent(encodedMatch[1]));
    } catch {
      return safeFileName(encodedMatch[1]);
    }
  }

  const plainMatch = disposition.match(/filename="?([^";]+)"?/i);
  return safeFileName(plainMatch?.[1] || fallback);
}

async function responseError(response: Response): Promise<DownloadResult> {
  if (response.status === 401) {
    return { ok: false, error: "登录状态已失效，请重新登录后下载。", needsLogin: true };
  }

  let error = "";
  let code = "";
  try {
    const body = await response.json();
    error = body?.error || body?.message || `下载失败：${response.status}`;
    code = body?.code || "";
  } catch {
    error = `下载失败：${response.status}`;
  }
  return { ok: false, error, membershipRequired: ["ANNUAL_MEMBERSHIP_REQUIRED", "MEMBERSHIP_REQUIRED", "MATERIAL_QUOTA_EXCEEDED", "BATCH_MEMBERSHIP_REQUIRED"].includes(code) };
}

export async function downloadAuthenticatedUrl(url: string, fallbackFileName: string, redeem = false, expectedZipCount?: number): Promise<DownloadResult> {
  const response = await fetch(url, {
    credentials: "same-origin",
    ...(redeem ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ redeem: true }) } : {})
  });

  if (!response.ok) {
    return responseError(response);
  }

  if (expectedZipCount !== undefined && (response.headers.get("content-type") !== "application/zip" ||
      Number(response.headers.get("X-Material-Count")) !== expectedZipCount)) {
    return { ok: false, error: "资料包内容已变化，请刷新页面后重新下载。" };
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = fileNameFromDisposition(response.headers.get("content-disposition"), fallbackFileName);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);

  return { ok: true };
}

async function downloadMaterialWithBrowserHandoff(material: Material, redeem: boolean): Promise<DownloadResult> {
  const fileUrl = material.file_url!;
  if (redeem) {
    const unlockResponse = await fetch(fileUrl, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ redeem: true, unlockOnly: true })
    });
    if (!unlockResponse.ok) return responseError(unlockResponse);
  }

  const response = await fetch(fileUrl, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ browserLink: true })
  });
  if (!response.ok) return responseError(response);
  const data = await response.json().catch(() => null) as { ticket?: unknown } | null;
  if (typeof data?.ticket !== "string" || !data.ticket) {
    return { ok: false, error: "下载链接生成失败，请稍后重试。" };
  }

  const target = new URL(fileUrl, window.location.origin);
  target.searchParams.set("ticket", data.ticket);
  target.searchParams.set("handoff", "1");
  window.location.assign(target.toString());
  return { ok: true };
}

export async function downloadMaterialFile(material: Material, redeem = false): Promise<DownloadResult> {
  if (!material.file_url) return { ok: false, error: "该资料暂未上传可下载文件。" };
  const inWechat = /MicroMessenger/i.test(navigator.userAgent);
  let result: DownloadResult;
  try {
    result = inWechat
      ? await downloadMaterialWithBrowserHandoff(material, redeem)
      : await downloadAuthenticatedUrl(material.file_url, material.file_name || material.title, redeem);
  } catch {
    result = { ok: false, error: "网络异常，请稍后重试。" };
  }
  // 微信专用页在实际返回文件时由服务端记录，避免仅打开提示页就生成下载记录。
  if (result.ok && !inWechat) await rememberDownload(material);
  return result;
}

export async function downloadMaterialsAsZip(materials: Material[]): Promise<BatchDownloadResult> {
  if (!materials.length) return { ok: false, downloaded: [], failures: [], error: "请先选择需要下载的资料。" };
  const response = await fetch("/api/content-units/batch-download", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ slugs: materials.map((item) => item.slug || item.id) })
  });
  if (!response.ok) {
    const failure = await responseError(response);
    return { ok: false, downloaded: [], failures: [{ material: materials[0], ...failure }], error: failure.error };
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = `小宣资料库-批量下载-${new Date().toISOString().slice(0, 10)}.zip`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  await Promise.all(materials.map((material) => rememberDownload(material)));
  return { ok: true, downloaded: materials, failures: [] };
}

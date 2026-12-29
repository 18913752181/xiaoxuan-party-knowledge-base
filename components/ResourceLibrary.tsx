"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { downloadMaterialFile, downloadMaterialsAsZip, isAndroidWechat } from "@/lib/download-file";
import { getArticleSlug, listMyFavorites, toggleFavorite } from "@/lib/favorites";
import { formatDisplayDay } from "@/lib/format-date";
import type { Material } from "@/lib/types";
import { FileTypeIcon } from "@/components/FileTypeIcon";
import { DimmoCompanion } from "@/components/DimmoCompanion";
import { useAuth } from "@/contexts/AuthContext";
import { useMaterialAccess } from "@/components/useMaterialAccess";
import SupportCard, { shouldShowSupportCard } from "@/components/SupportCard";
import { openLoginModal } from "@/components/LoginModal";

const topicAllOption = "全部专题";
const libraryPageSize = 12;
type SortMode = "updated" | "popular";

const formatCount = new Intl.NumberFormat("zh-CN");

export function ResourceLibrary({
  initialMaterials,
  initialKeyword = "",
  initialTopic = "",
  libraryOnly = false,
  frequentTopics = [],
  weeklyUpdateCount = 0
}: {
  initialMaterials: Material[];
  initialKeyword?: string;
  initialTopic?: string;
  libraryOnly?: boolean;
  frequentTopics?: string[];
  weeklyUpdateCount?: number;
}) {
  const router = useRouter();
  const { profile, loading } = useAuth();
  const accessResult = useMaterialAccess(libraryOnly);
  const canBatchDownload = accessResult?.access?.canDownload === true;
  const [materials, setMaterials] = useState<Material[]>(initialMaterials);
  const [keyword, setKeyword] = useState(initialKeyword);
  const [submittedKeyword, setSubmittedKeyword] = useState(initialKeyword);
  useEffect(() => {
    const updateTitle = () => {
      const title = !libraryOnly && window.location.hash === "#submit-question"
        ? "提问"
        : submittedKeyword.trim() ? "搜索" : libraryOnly ? "全部资料" : "资料库首页";
      document.title = title + " | 小宣资料库";
    };
    updateTitle();
    window.addEventListener("hashchange", updateTitle);
    return () => window.removeEventListener("hashchange", updateTitle);
  }, [libraryOnly, submittedKeyword]);

  const [topic, setTopic] = useState(initialTopic || topicAllOption);
  const [favoriteSlugs, setFavoriteSlugs] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [page, setPage] = useState(1);
  const [showMembershipNotice, setShowMembershipNotice] = useState(false);
  const [supportMaterial, setSupportMaterial] = useState<Material | null>(null);
  const [sortMode, setSortMode] = useState<SortMode>("updated");
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([]);
  const [isBatchDownloading, setIsBatchDownloading] = useState(false);
  const [isBatchDownloadNoticeOpen, setIsBatchDownloadNoticeOpen] = useState(false);
  const [downloadingSlug, setDownloadingSlug] = useState<string | null>(null);
  const [folderPath, setFolderPath] = useState("");

  useEffect(() => {
    setMaterials(initialMaterials);
  }, [initialMaterials]);

  useEffect(() => {
    let active = true;
    listMyFavorites().then(({ rows, error }) => {
      if (!error && active) setFavoriteSlugs(rows.map((row) => row.article_slug));
    }).catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlKeyword = params.get("q") || initialKeyword;
    setKeyword(urlKeyword);
    setSubmittedKeyword(urlKeyword);
    setTopic(initialTopic || params.get("topic") || topicAllOption);
  }, [initialKeyword, initialTopic]);

  // The server already returns the persisted admin order, falling back to
  // update time before a manual order exists. Sorting again here used to hide
  // a saved drag-and-drop order on the public site.
  const sortedMaterials = materials;
  const popularMaterials = useMemo(
    () => [...materials].sort((a, b) => popularity(b) - popularity(a)),
    [materials]
  );
  const displayMaterials = libraryOnly && sortMode === "popular" ? popularMaterials : sortedMaterials;

  const topicCounts = useMemo(() => {
    const counts = new Map<string, number>();
    materials.forEach((item) => {
      const name = item.topic || item.category;
      if (name) counts.set(name, (counts.get(name) || 0) + 1);
    });
    return counts;
  }, [materials]);

  const filteredMaterials = useMemo(() => {
    const query = submittedKeyword.trim().toLowerCase();
    return displayMaterials.filter((material) => {
      const materialTopic = material.topic || material.category;
      const searchableText = [material.title, material.description, material.summary, material.category, materialTopic, material.stage, material.file_type, material.file_name, material.folderPath, ...(material.tags || [])]
        .join(" ")
        .toLowerCase();
      return (topic === topicAllOption || materialTopic === topic) && (!query || searchableText.includes(query));
    });
  }, [displayMaterials, submittedKeyword, topic]);

  const childFolders = useMemo(() => {
    if (!libraryOnly) return [];
    const prefix = folderPath ? `${folderPath}/` : "";
    const counts = new Map<string, number>();
    filteredMaterials.forEach((material) => {
      const path = normalizeFolderPath(material.folderPath);
      if (!path || (folderPath && !path.startsWith(prefix))) return;
      const remainder = folderPath ? path.slice(prefix.length) : path;
      const childName = remainder.split("/")[0];
      if (!childName) return;
      const childPath = prefix + childName;
      counts.set(childPath, (counts.get(childPath) || 0) + 1);
    });
    return Array.from(counts, ([path, count]) => ({ path, name: path.split("/").pop() || path, count }));
  }, [filteredMaterials, folderPath, libraryOnly]);

  const scopedMaterials = useMemo(() => {
    if (!libraryOnly) return filteredMaterials;
    return filteredMaterials.filter((material) => normalizeFolderPath(material.folderPath) === folderPath);
  }, [filteredMaterials, folderPath, libraryOnly]);

  useEffect(() => {
    setPage(1);
    setFolderPath("");
  }, [submittedKeyword, topic, sortMode]);

  const totalPages = libraryOnly ? Math.max(1, Math.ceil(scopedMaterials.length / libraryPageSize)) : 1;
  const currentPage = Math.min(page, totalPages);
  const visibleMaterials = libraryOnly
    ? scopedMaterials.slice((currentPage - 1) * libraryPageSize, currentPage * libraryPageSize)
    : scopedMaterials.slice(0, 3);
  const downloadableVisibleMaterials = visibleMaterials.filter((material) => Boolean(material.file_url));
  const allVisibleSelected = downloadableVisibleMaterials.length > 0 && downloadableVisibleMaterials.every((material) => selectedSlugs.includes(getArticleSlug(material)));

  function changePage(nextPage: number) {
    setPage(Math.min(Math.max(nextPage, 1), totalPages));
    window.requestAnimationFrame(() => document.getElementById("latest-materials")?.scrollIntoView({ block: "start" }));
  }

  const searchResults = useMemo(() => {
    const query = submittedKeyword.trim().toLowerCase();
    if (!query) return [];
    return displayMaterials
      .filter((material) => {
        const searchableText = [
          material.title,
          material.file_name,
          material.topic,
          material.category,
          material.description,
          material.summary,
          ...(material.tags || [])
        ]
          .join(" ")
          .toLowerCase();
        return searchableText.includes(query);
      });
  }, [displayMaterials, submittedKeyword]);

  const showSearchMode = !libraryOnly && Boolean(submittedKeyword.trim());

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmittedKeyword(keyword.trim());
  }

  function clearSearch() {
    setKeyword("");
    setSubmittedKeyword("");
  }

  function updateMaterialCount(articleSlug: string, field: "download_count" | "favorite_count", value: number) {
    setMaterials((current) => current.map((item) => (getArticleSlug(item) === articleSlug ? { ...item, [field]: value } : item)));
  }

  async function onToggleFavorite(material: Material) {
    const result = await toggleFavorite(material, favoriteSlugs);
    if (!result.ok) return setMessage(result.error);
    const articleSlug = getArticleSlug(material);
    setFavoriteSlugs((current) => (result.favorited ? [...current, articleSlug] : current.filter((slug) => slug !== articleSlug)));
    if (typeof result.favoriteCount === "number") updateMaterialCount(articleSlug, "favorite_count", result.favoriteCount);
    setMessage(result.favorited ? "已收藏。" : "已取消收藏。");
  }

  async function download(material: Material) {
    if (downloadingSlug) return;
    if (material.file_url && isAndroidWechat()) {
      router.push("/membership/materials?slug=" + encodeURIComponent(getArticleSlug(material)));
      return;
    }
    setDownloadingSlug(getArticleSlug(material));
    setMessage("正在准备下载...");
    const result = await downloadMaterialFile(material);
    setDownloadingSlug(null);
    if (!result.ok) {
      if (result.membershipRequired) {
        router.push("/membership/materials?slug=" + encodeURIComponent(getArticleSlug(material)));
        setMessage("");
        return;
      }
      setMessage(result.error || "下载失败。");
      if (result.needsLogin) {
        window.setTimeout(openLoginModal, 300);
      }
      return;
    }
    updateMaterialCount(getArticleSlug(material), "download_count", material.download_count + 1);
    setMessage("文件下载已开始。");
    if (shouldShowSupportCard()) setSupportMaterial(material);
  }

  function toggleSelection(material: Material) {
    if (!material.file_url) return;
    const slug = getArticleSlug(material);
    setSelectedSlugs((current) => current.includes(slug) ? current.filter((item) => item !== slug) : [...current, slug]);
  }

  function toggleVisibleSelection() {
    const visibleSlugs = downloadableVisibleMaterials.map(getArticleSlug);
    setSelectedSlugs((current) => allVisibleSelected
      ? current.filter((slug) => !visibleSlugs.includes(slug))
      : Array.from(new Set([...current, ...visibleSlugs]))
    );
  }

  async function batchDownload() {
    if (!canBatchDownload) return setMessage("请开通资料库年卡后使用批量下载。");
    const selectedMaterials = materials.filter((material) => selectedSlugs.includes(getArticleSlug(material)) && material.file_url);
    if (!selectedMaterials.length) return setMessage("请先选择需要下载的资料。");

    setIsBatchDownloading(true);
    setMessage("正在打包资料，请稍候…");
    setShowMembershipNotice(false);
    try {
      const result = await downloadMaterialsAsZip(selectedMaterials);
      const downloadedSlugs = result.downloaded.map(getArticleSlug);
      setSelectedSlugs((current) => current.filter((slug) => !downloadedSlugs.includes(slug)));
      result.downloaded.forEach((material) => {
        updateMaterialCount(getArticleSlug(material), "download_count", material.download_count + 1);
      });

      const loginFailure = result.failures.find((failure) => failure.needsLogin);
      const membershipFailure = result.failures.some((failure) => failure.membershipRequired);
      if (!result.ok && membershipFailure) {
        setShowMembershipNotice(true);
        setMessage("");
      } else if (!result.ok) {
        setMessage(result.error || "批量下载失败，请稍后重试。");
      } else if (result.failures.length) {
        setMessage(`已打包 ${result.downloaded.length} 份资料，另有 ${result.failures.length} 份因权限或文件状态未能下载。`);
      } else {
        setMessage(`已将 ${result.downloaded.length} 份资料打包为 ZIP，下载已开始。`);
      }

      if (loginFailure) {
        window.setTimeout(openLoginModal, 300);
      }
    } catch {
      setMessage("资料打包失败，请稍后重试。");
    } finally {
      setIsBatchDownloading(false);
    }
  }

  function openFolder(nextPath: string) {
    setFolderPath(nextPath);
    setPage(1);
    window.requestAnimationFrame(() => document.getElementById("latest-materials")?.scrollIntoView({ block: "start" }));
  }

  function requestBatchDownload() {
    if (!selectedSlugs.length || isBatchDownloading) return;
    if (loading || (profile && !accessResult)) {
      setMessage("正在核验下载权限，请稍候再试。");
      return;
    }
    if (!profile) {
      openLoginModal();
      return;
    }
    if (accessResult?.error) return;
    if (!canBatchDownload) {
      setShowMembershipNotice(true);
      return;
    }
    if (selectedSlugs.length > 50) {
      setMessage("每次最多可打包 50 份资料，请分批下载。");
      return;
    }
    setMessage("");
    setIsBatchDownloadNoticeOpen(true);
  }

  function confirmBatchDownload() {
    setIsBatchDownloadNoticeOpen(false);
    void batchDownload();
  }

  return (
    <div className="xuan-shell">
      <section className={libraryOnly ? "bg-white" : "bg-brand-paper"}>
        <div className={`mx-auto px-5 ${libraryOnly ? "max-w-6xl py-8 lg:px-8 lg:py-10" : "max-w-5xl pb-3 pt-12 text-center lg:px-8 lg:pb-4 lg:pt-16"}`}>
          {!libraryOnly && (
            <div className="mx-auto max-w-3xl">
              <div className="flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-5">
                <DimmoCompanion />
                <h1 className="xuan-display-title text-center text-4xl leading-tight text-brand-ink md:text-5xl">
                  工作资料，<span className="xuan-highlight">马上找到</span>
                </h1>
              </div>
            </div>
          )}
          <form onSubmit={submitSearch} className={`xuan-search-shell ${libraryOnly ? "max-w-3xl" : "mt-8"} flex items-center rounded-3xl p-2 pl-5 transition-[border-color,box-shadow] duration-150`}>
            <span className="mr-3 text-xl text-neutral-400" aria-hidden="true">⌕</span>
            <label htmlFor="material-search" className="sr-only">搜索资料</label>
            <input id="material-search" type="search" value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索发展党员、换届选举……" className="h-14 min-w-0 flex-1 bg-transparent text-sm text-brand-ink outline-none placeholder:text-neutral-500 md:text-base" />
            {submittedKeyword ? <button type="button" onClick={clearSearch} className="h-12 shrink-0 px-3 text-sm text-neutral-400 transition-colors hover:text-brand-red">清除</button> : null}
            <button type="submit" className="h-12 shrink-0 rounded-2xl border border-[#dfe3e7] bg-[#f4f5f6] px-5 text-sm font-semibold text-[#30343a] transition-[background-color,border-color,transform] duration-150 hover:border-[#cfd5db] hover:bg-[#e9ecef] active:scale-[0.98]">查找</button>
          </form>
          {showSearchMode ? (
            <div className="mt-3 overflow-hidden rounded-2xl border border-[#e7ded5] bg-white shadow-lg">
              <div className="border-b border-[#eeeae4] px-4 py-3 text-sm text-neutral-500">
                共找到 <span className="font-semibold text-[#9a4650]">{searchResults.length}</span> 份资料
              </div>
              {searchResults.length ? (
                <div className="divide-y divide-[#eeeae4]">
                  {searchResults.map((material) => {
                    const slug = getArticleSlug(material);
                    return (
                      <Link
                        key={material.id}
                        prefetch={false} href={`/materials/${slug}`}
                        className="flex items-center justify-between gap-4 px-4 py-3 transition-colors duration-150 hover:bg-[#faf6f2]"
                      >
                        <div className="min-w-0">
                          <span className="block truncate text-sm font-medium text-brand-ink">{displayMaterialTitle(material.title)}</span>
                          <span className="mt-1 block text-xs text-neutral-400">
                            {material.topic || material.category || "未分类"} · {material.file_type || "资料"}
                          </span>
                        </div>
                        <span className="shrink-0 text-xs text-[#9a4650]">查看</span>
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <p className="px-4 py-5 text-center text-sm text-neutral-400">没有找到对应名称的资料</p>
              )}
            </div>
          ) : null}
        </div>
      </section>

      {!libraryOnly && !showSearchMode ? (
        <div className="bg-white">
          <dl className="mx-auto grid max-w-6xl grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-3 px-5 pb-5 pt-3 text-sm sm:gap-x-4 sm:text-base lg:px-8">
            <dt className="text-lg font-bold text-brand-ink sm:text-xl">本周更新</dt>
            <dd className="text-neutral-600">已更新<strong className="text-xl font-semibold leading-none text-amber-700 sm:text-2xl">{formatCount.format(weeklyUpdateCount)}</strong>份资料，每周持续更新！</dd>
            <dt className="text-lg font-bold text-brand-ink sm:text-xl">平台汇总</dt>
            <dd className="text-neutral-600">
              共有<strong className="text-xl font-semibold leading-none text-amber-700 sm:text-2xl">{formatCount.format(materials.length)}</strong>份优质资料，加入会员免费下载！
            </dd>
          </dl>
        </div>
      ) : null}

      {showSearchMode ? null : <div className="mx-auto max-w-6xl space-y-11 px-5 py-9 lg:px-8 lg:py-12">
        {!libraryOnly ? (
          <section>
            <SectionHeader title="高频工作" />
            <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6 sm:gap-2.5">
              {frequentTopics.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => router.push(`/library/materials?topic=${encodeURIComponent(name)}`)}
                  className="group inline-flex min-h-11 items-center justify-center rounded-xl border border-brand-line bg-white px-1.5 py-2 text-center transition-colors hover:bg-[#fff8f8] sm:px-3"
                >
                  <span className="text-sm font-medium text-brand-ink transition-colors duration-150 group-hover:text-brand-red">{name}</span>
                </button>
              ))}
              <Link
                href="/library/materials"
                className="inline-flex min-h-11 items-center justify-center gap-1 rounded-xl bg-[#263c36] px-1.5 py-2 text-center text-sm font-semibold text-white transition-colors hover:bg-[#38574f] sm:px-3"
              >
                全部专题 <span aria-hidden="true">›</span>
              </Link>
            </div>
          </section>
        ) : null}

        <section id="latest-materials" className="scroll-mt-28">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <SectionHeader title={topic === topicAllOption ? (libraryOnly ? "资料列表" : "最新资料") : topic} subtitle={libraryOnly ? `共 ${filteredMaterials.length} 份` : undefined} />
            {libraryOnly ? (
              <div className="flex flex-wrap gap-2">
                  <label htmlFor="topic-filter" className="sr-only">按专题筛选资料</label>
                  <select id="topic-filter" value={topic} onChange={(event) => { setTopic(event.target.value); setShowMembershipNotice(false); }} className="h-11 rounded-xl border border-brand-line bg-white px-4 text-sm text-neutral-600 outline-none transition-colors focus:border-[#d9a6ac] focus:ring-2 focus:ring-[#f5d8db]">
                    <option value={topicAllOption}>{topicAllOption}</option>
                    {Array.from(topicCounts.keys()).map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                  <label htmlFor="sort-filter" className="sr-only">资料排序</label>
                  <select id="sort-filter" value={sortMode} onChange={(event) => setSortMode(event.target.value as SortMode)} className="h-11 rounded-xl border border-brand-line bg-white px-4 text-sm text-neutral-600 outline-none transition-colors focus:border-[#d9a6ac] focus:ring-2 focus:ring-[#f5d8db]">
                    <option value="updated">最近更新</option>
                    <option value="popular">下载最多</option>
                  </select>
              </div>
            ) : null}
          </div>

          {libraryOnly && topicCounts.size ? (
            <div className="mt-4 flex gap-2 overflow-x-auto pb-1" aria-label="常用专题快捷筛选">
              {[topicAllOption, ...Array.from(topicCounts.keys()).slice(0, 7)].map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => { setTopic(name); setShowMembershipNotice(false); }}
                  aria-pressed={topic === name}
                  className={`min-h-10 shrink-0 rounded-xl px-3.5 text-sm transition-[background-color,color,border-color,transform] duration-150 active:scale-[0.98] ${topic === name ? "border border-brand-red bg-[#fff1f2] font-medium text-brand-red" : "border border-brand-line bg-white text-neutral-600 hover:border-[#d9a6ac] hover:bg-[#fafbfc]"}`}
                >
                  {name}
                </button>
              ))}
            </div>
          ) : null}

          {libraryOnly && !showMembershipNotice && downloadableVisibleMaterials.length ? (
            <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-brand-line bg-[#fafbfc] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <button type="button" onClick={toggleVisibleSelection} className="min-h-10 rounded-xl border border-[#dfe3e7] bg-white px-3.5 font-medium text-neutral-700 transition-[border-color,background-color,transform] duration-150 hover:border-[#cbd2d9] hover:bg-[#f8f9fa] active:scale-[0.98]">
                  {allVisibleSelected ? "取消本页全选" : "本页全选"}
                </button>
                <span className="text-neutral-500" aria-live="polite">已选 <b className="font-semibold text-brand-ink">{selectedSlugs.length}</b> 份</span>
                {selectedSlugs.length ? <button type="button" onClick={() => setSelectedSlugs([])} className="min-h-10 px-1 text-neutral-500 hover:text-brand-red">清空选择</button> : null}
              </div>
              <div className="w-full shrink-0 sm:w-80">
                <button type="button" onClick={requestBatchDownload} disabled={!selectedSlugs.length || isBatchDownloading} className="min-h-11 w-full rounded-xl border border-[#eee1c7] bg-[#fff9ec] px-5 text-sm font-semibold text-[#80612e] transition-[background-color,border-color,transform] duration-150 hover:border-[#e3c98f] hover:bg-[#fff1d2] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50">
                  {isBatchDownloading ? "正在打包..." : `批量下载${selectedSlugs.length ? `（${selectedSlugs.length}）` : ""}`}
                </button>
                <p className="mt-2 text-xs leading-5 text-neutral-400">仅限本人工作使用，请勿转售、公开传播或异常高频下载。</p>
              </div>
            </div>
          ) : null}

          {libraryOnly && folderPath ? (
            <nav className="mt-4 flex flex-wrap items-center gap-1.5 text-sm text-neutral-500" aria-label="文件夹路径">
              <button type="button" onClick={() => openFolder("")} className="rounded-lg px-2 py-1 transition-colors hover:bg-[#f1f3f5] hover:text-brand-ink">全部资料</button>
              {folderPath.split("/").map((name, index, parts) => {
                const path = parts.slice(0, index + 1).join("/");
                return <span key={path} className="inline-flex items-center gap-1.5"><span aria-hidden="true">/</span><button type="button" onClick={() => openFolder(path)} className="rounded-lg px-2 py-1 transition-colors hover:bg-[#f1f3f5] hover:text-brand-ink">{name}</button></span>;
              })}
            </nav>
          ) : null}

          {libraryOnly && childFolders.length ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="资料文件夹">
              {childFolders.map((folder) => (
                <button key={folder.path} type="button" onClick={() => openFolder(folder.path)} className="group flex min-h-20 items-center justify-between gap-4 rounded-2xl border border-brand-line bg-white px-5 py-4 text-left transition-[border-color,background-color,transform,box-shadow] duration-150 hover:border-[#cfd5db] hover:bg-[#fafbfc] hover:shadow-[0_8px_18px_rgba(35,43,52,0.035)] active:scale-[0.99]">
                  <span className="min-w-0"><span className="block truncate text-sm font-semibold text-brand-ink">{folder.name}</span><span className="mt-1 block text-xs text-neutral-400">文件夹 · {folder.count} 份资料</span></span>
                  <span className="text-lg text-neutral-300 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true">›</span>
                </button>
              ))}
            </div>
          ) : null}

          {isBatchDownloadNoticeOpen ? (
            <div className="fixed inset-0 z-[60] flex items-end justify-center bg-[#172f35]/20 p-4 sm:items-center" role="presentation" onMouseDown={() => setIsBatchDownloadNoticeOpen(false)}>
              <section role="dialog" aria-modal="true" aria-labelledby="batch-download-notice-title" aria-describedby="batch-download-notice-description" className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-[#dfe3e7] bg-white p-6 shadow-[0_20px_60px_rgba(35,43,52,0.18)]" onMouseDown={(event) => event.stopPropagation()}>
                <p className="text-sm font-medium text-[#6c757d]">使用提示</p>
                <h2 id="batch-download-notice-title" className="mt-2 text-xl font-semibold text-brand-ink">确认批量下载</h2>
                <p id="batch-download-notice-description" className="mt-3 text-sm leading-6 text-neutral-600">为了保护原创资料和正常会员体验，批量下载仅限本人正常工作使用。</p>

                <p className="mt-3 text-sm font-medium text-brand-ink">已选 {selectedSlugs.length} 份资料，打包为 ZIP。</p>
                <p className="mt-1 text-xs text-neutral-500">每包最多 50 份，合计不超过 100 MB。</p>
                <ul className="mt-4 space-y-2 rounded-xl bg-[#f7f8f9] px-4 py-3 text-sm leading-6 text-neutral-600">
                  <li>仅限本人工作使用</li>
                  <li>请勿转售、公开传播、批量复制或用于搭建同类资料库</li>
                </ul>
                <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <button type="button" onClick={() => setIsBatchDownloadNoticeOpen(false)} className="min-h-11 rounded-xl border border-[#dfe3e7] bg-white px-4 text-sm font-medium text-neutral-600 transition-colors hover:bg-[#f7f8f9] active:scale-[0.98]">取消</button>
                  <button type="button" onClick={confirmBatchDownload} disabled={isBatchDownloading} className="disabled:cursor-not-allowed disabled:opacity-50 min-h-11 rounded-xl border border-[#dfe3e7] bg-[#f4f5f6] px-4 text-sm font-semibold text-[#30343a] transition-[background-color,border-color,transform] hover:border-[#cfd5db] hover:bg-[#e9ecef] active:scale-[0.98]">确认并下载</button>
                </div>
              </section>
            </div>
          ) : null}

          {showMembershipNotice ? (
            <div className="mt-5 rounded-3xl border-2 border-brand-red bg-[#fff8f8] px-6 py-7 text-center shadow-[0_12px_30px_rgba(166,62,71,0.06)]">
              <p role="status" className="text-base font-medium text-brand-red">开通资料库年卡，有效期内可下载全站资料。</p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button type="button" onClick={() => setShowMembershipNotice(false)} className="rounded-xl border border-brand-line bg-white px-5 py-2.5 text-sm text-neutral-600 transition-colors hover:bg-[#fafbfc]">返回资料列表</button>
                <Link href="/membership/payment" className="rounded-xl bg-brand-red px-5 py-2.5 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-brand-darkRed active:scale-[0.98]">开通资料库年卡</Link>
              </div>
            </div>
          ) : (
          <>
          {accessResult?.error ? <p role="status" className="mt-4 text-sm text-neutral-600">{accessResult.error}</p> : null}
          {message ? <div className="mt-4 rounded-xl border border-[#efd5d8] bg-[#fff8f8] px-4 py-3 text-sm text-[#7d4d53]">{message}</div> : null}
          {supportMaterial ? <SupportCard material={supportMaterial} onClose={() => setSupportMaterial(null)} /> : null}
          <div className="xuan-workspace mt-4 divide-y divide-[#e8ebee] overflow-hidden rounded-2xl">
            {visibleMaterials.map((material) => {
              const slug = getArticleSlug(material);
              const isFavorite = favoriteSlugs.includes(slug);
              const isSelected = selectedSlugs.includes(slug);
              return (
                <article key={material.id} className={`grid gap-4 p-5 transition-colors duration-150 md:grid-cols-[minmax(0,1fr)_150px] md:items-center ${isSelected ? "bg-[#fff4f5]" : "hover:bg-[#fafbfc]"}`}>
                  <div className="flex min-w-0 items-start gap-4">
                    {libraryOnly ? (
                      <label className={`mt-3 flex h-5 w-5 shrink-0 items-center justify-center ${material.file_url ? "cursor-pointer" : "cursor-not-allowed opacity-35"}`}>
                        <input type="checkbox" checked={isSelected} disabled={!material.file_url} onChange={() => toggleSelection(material)} aria-label={`选择${displayMaterialTitle(material.title)}`} className="h-4 w-4 rounded border-[#c7cdd3] accent-[#a63e47] focus:ring-2 focus:ring-[#f5d8db]" />
                      </label>
                    ) : null}
                    <FileTypeIcon fileType={material.file_type} />
                    <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                      <span>{material.topic || material.category}</span><span>·</span><span>{material.file_type}</span>
                    </div>
                    <Link prefetch={false} href={`/materials/${slug}`} title={material.title} className="material-title mt-2 block text-lg font-semibold leading-7 text-brand-ink transition-colors duration-150 hover:text-brand-red"><span className="xuan-hover-highlight">{displayMaterialTitle(material.title)}</span></Link>
                    {meaningful(material.scenarios || material.description || material.summary) ? <p className="mt-2 line-clamp-2 text-sm leading-6 text-neutral-500">适用场景：{material.scenarios || material.description || material.summary}</p> : null}
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-400">
                      <span>更新 {formatDisplayDay(material.updated_at)}</span>
                      {material.downloadable || material.file_url ? null : <span>仅查看</span>}
                      {material.file_url && hasFillingGuide(material) ? <span className="text-[#7d6268]">含填写说明</span> : null}
                    </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 md:justify-end">
                    <button type="button" onClick={() => onToggleFavorite(material)} aria-label={isFavorite ? "取消收藏" : "收藏资料"} className="flex h-11 w-11 items-center justify-center rounded-xl border border-brand-line text-lg text-[#a7793b] transition-[border-color,background-color,transform] duration-150 ease-out hover:border-[#e2c693] hover:bg-[#fffaf0] active:scale-[0.97]">{isFavorite ? "★" : "☆"}</button>
                    {material.file_url ? <button type="button" onClick={() => void download(material)} disabled={Boolean(downloadingSlug)} className="disabled:cursor-not-allowed disabled:opacity-50 min-h-11 rounded-xl border border-[#eee1c7] bg-[#fff9ec] px-5 py-2.5 text-sm font-medium text-[#80612e] transition-[background-color,border-color,transform] duration-150 ease-out hover:border-[#e3c98f] hover:bg-[#fff1d2] active:scale-[0.97]">{downloadingSlug === slug ? "下载中…" : "下载"}</button>
                      : <Link href={"/materials/" + slug} className="min-h-11 rounded-xl border border-brand-line bg-white px-5 py-2.5 text-sm">查看资料</Link>}
                  </div>
                </article>
              );
            })}
          </div>
          {libraryOnly && totalPages > 1 ? (
            <nav className="mt-6 flex items-center justify-center gap-2" aria-label="资料分页">
              <button type="button" onClick={() => changePage(currentPage - 1)} disabled={currentPage === 1} className="min-h-11 rounded-xl border border-brand-line bg-white px-4 text-sm text-neutral-600 transition-[background-color,transform] duration-150 ease-out hover:bg-[#f1f3f5] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40">上一页</button>
              <span className="px-2 text-sm text-neutral-600" aria-live="polite">第 {currentPage} / {totalPages} 页</span>
              <button type="button" onClick={() => changePage(currentPage + 1)} disabled={currentPage === totalPages} className="min-h-11 rounded-xl border border-brand-line bg-white px-4 text-sm text-neutral-600 transition-[background-color,transform] duration-150 ease-out hover:bg-[#f1f3f5] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40">下一页</button>
            </nav>
          ) : null}
          {!scopedMaterials.length && !childFolders.length ? <div className="xuan-quiet-card mt-4 rounded-2xl p-10 text-center text-sm text-neutral-500">没有找到匹配资料，请更换关键词、专题或文件夹。</div> : null}
          {!libraryOnly && filteredMaterials.length ? (
            <p className="mt-4 text-center text-xs text-neutral-400">
              首页仅展示最新 3 份，全部资料请前往
              <Link href="/library/materials" className="ml-1 text-[#9a4650] hover:underline">资料库</Link>
              。
            </p>
          ) : null}
          </>
          )}
        </section>


        {!libraryOnly ? <QuestionEntry /> : null}
      </div>}
    </div>
  );
}

function QuestionEntry() {
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [publicQuestions, setPublicQuestions] = useState<Array<{ id: string; question: string; answer: string }>>([]);
  const [activeQuestion, setActiveQuestion] = useState(0);
  const questionTrack = useRef<HTMLDivElement>(null);

  function showQuestion(index: number) {
    const track = questionTrack.current;
    if (!track) return;
    track.scrollTo({
      left: index * track.clientWidth,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"
    });
  }

  useEffect(() => {
    fetch("/api/questions", { cache: "no-store" })
      .then((response) => response.json())
      .then((rows) => setPublicQuestions(Array.isArray(rows) ? rows : []))
      .catch(() => setPublicQuestions([]));
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const question = String(form.get("question") || "").trim();
    if (!question) return;
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/questions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "提交失败，请稍后重试。");
      setSubmitted(true);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "提交失败，请稍后重试。");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-5">
      {submitted ? <section id="submit-question" className="scroll-mt-28 rounded-3xl border border-[#efd5d8] bg-[#fff5f5] p-8 text-center"><div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-brand-red text-lg text-white">✓</div><h2 className="mt-3 text-xl font-semibold text-brand-ink">问题提交成功</h2><p className="mt-2 text-sm text-neutral-500">我们会整理高频需求，持续补充资料。</p></section> : <section id="submit-question" className="scroll-mt-28 rounded-3xl border border-brand-line bg-[#fafbfc] p-5 md:p-6">
        <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <textarea id="question-input" name="question" required maxLength={500} aria-label="输入问题" placeholder="输入你遇到的问题或想找的资料" className="min-h-20 min-w-0 flex-1 resize-none rounded-xl border border-brand-line bg-white px-4 py-3 text-sm leading-6 outline-none placeholder:text-neutral-400 focus:border-[#d9a6ac] focus:ring-2 focus:ring-[#f5d8db] sm:min-h-16" />
          <button type="submit" disabled={submitting} className="h-12 shrink-0 rounded-xl bg-brand-red px-5 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-brand-darkRed active:scale-[0.98] disabled:opacity-50">{submitting ? "提交中" : "提交问题"}</button>
        </form>
        {error ? <p className="mt-3 text-sm text-brand-red">{error}</p> : null}
      </section>}
      {publicQuestions.length ? <section className="min-w-0 overflow-hidden rounded-3xl border border-brand-line bg-white p-5 md:p-6" aria-label="答疑区">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-semibold text-brand-ink">答疑区</h2>
          {publicQuestions.length > 1 && <div className="flex items-center gap-2 text-sm text-neutral-500">
            <button type="button" aria-label="上一条答疑" disabled={activeQuestion === 0}
              onClick={() => showQuestion(activeQuestion - 1)}
              className="h-10 w-10 rounded-full border border-brand-line text-xl disabled:opacity-30">‹</button>
            <span aria-live="polite" className="tabular-nums">{activeQuestion + 1} / {publicQuestions.length}</span>
            <button type="button" aria-label="下一条答疑" disabled={activeQuestion === publicQuestions.length - 1}
              onClick={() => showQuestion(activeQuestion + 1)}
              className="h-10 w-10 rounded-full border border-brand-line text-xl disabled:opacity-30">›</button>
          </div>}
        </div>
        <div ref={questionTrack} className="mt-3 flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          onScroll={event => {
            const track = event.currentTarget;
            if (track.clientWidth) setActiveQuestion(Math.round(track.scrollLeft / track.clientWidth));
          }}>
          {publicQuestions.map(item => (
            <article key={item.id} className="w-full min-w-0 shrink-0 snap-start snap-always break-words">
              <div className="rounded-2xl bg-[#f1f3f5] px-4 py-3">
                <h3 className="text-sm font-semibold leading-6 text-brand-ink">问：{item.question}</h3>
                <p className="mt-2 whitespace-pre-wrap text-[13px] leading-[1.8] text-neutral-600">答：{item.answer}</p>
              </div>
              <Link href={"/questions/" + encodeURIComponent(item.id)} className="mt-2 inline-flex min-h-10 items-center text-xs text-neutral-500 underline underline-offset-4">查看详情和其他回答</Link>
            </article>
          ))}
        </div>
      </section> : null}
    </div>
  );
}

function SectionHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div>
      <h2 className="text-2xl font-semibold text-brand-ink">{title}</h2>
      {subtitle ? <p className="mt-1 text-sm text-neutral-500">{subtitle}</p> : null}
    </div>
  );
}

function popularity(material: Material) {
  return Number(material.download_count || 0) + Number(material.favorite_count || 0) * 2;
}

function meaningful(value?: string) {
  const text = String(value || "").trim();
  return Boolean(text && text !== "待补充" && text !== "无");
}

function hasFillingGuide(material: Material) {
  return meaningful(material.note) || meaningful(material.downloadNote) || meaningful(material.introduction);
}

function displayMaterialTitle(title: string) {
  return title.replace(/^【小宣资料库】\s*/, "").trim();
}

function normalizeFolderPath(value?: string) {
  return String(value || "")
    .replace(/\\/g, "/")
    .split("/")
    .map((item) => item.trim())
    .filter(Boolean)
    .join("/");
}

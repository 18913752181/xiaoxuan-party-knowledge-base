"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { downloadMaterialFile, isAndroidWechat } from "@/lib/download-file";
import { getArticleSlug, listMyFavorites, toggleFavorite } from "@/lib/favorites";
import { formatDisplayDay } from "@/lib/format-date";
import type { Material } from "@/lib/types";
import SupportCard, { shouldShowSupportCard } from "@/components/SupportCard";

function blocks(text?: string) {
  if (!text) return null;
  return text.split(/\n{2,}/).map((item) => <p key={item} className="whitespace-pre-wrap text-sm leading-6 text-neutral-600">{item.trim()}</p>);
}

function hasKnowledgeContent(text?: string) {
  const value = (text || "").trim();
  return Boolean(value && value !== "待补充" && value !== "暂无" && value !== "无");
}

const officialPolicyLinks = [
  {
    title: "中国共产党章程",
    href: "https://download.12371.cn/wenjian/2022/11/1/djcbesddz.pdf",
  },
  {
    title: "中国共产党基层组织选举工作条例",
    href: "https://www.idcpc.gov.cn/zgzc/zcwj/202008/t20200819_139529.html",
  },
  {
    title: "中国共产党支部工作条例（试行）",
    href: "https://www.idcpc.gov.cn/zgzc/zcwj/201912/t20191216_106820.html",
  },
  {
    title: "中国共产党党员教育管理工作条例",
    href: "https://www.12371.cn/special/dyjygztl/",
  },
  {
    title: "全国党员教育培训工作规划（2024-2028年）",
    href: "https://www.12371.cn/special/dyjygh20242028/",
  },
];

function policyLinks(text: string) {
  const items = text
    .split(/[；;\n]+/)
    .map((item) => item.trim().replace(/[。；;]+$/, ""))
    .filter(Boolean);

  return (
    <ul className="grid gap-3 text-sm leading-6">
      {items.map((item) => {
        const markdownLink = item.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
        const customLink = item.match(/^(.*?)\s*[|｜]\s*(https?:\/\/\S+)$/);
        const label = markdownLink?.[1]?.trim() || customLink?.[1]?.trim() || item;
        const customHref = markdownLink?.[2] || customLink?.[2];
        const normalizedLabel = label.replace(/[()（）－—-]/g, "");
        const official = officialPolicyLinks.find((policy) => {
          const normalizedTitle = policy.title.replace(/[()（）－—-]/g, "");
          return normalizedLabel.includes(normalizedTitle) || normalizedTitle.includes(normalizedLabel);
        });
        const href = customHref || official?.href;
        return (
          <li key={item}>
            {href ? (
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                className="text-brand-red underline decoration-[#d8bfc2] underline-offset-4 transition-colors duration-150 hover:text-brand-darkRed"
              >
                {label}
              </a>
            ) : (
              <span className="text-neutral-600">{label}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function cleanNetworkItems(items?: string[]) {
  return (items || []).map((item) => item.trim()).filter((item) => item && !["无", "暂无", "待补充"].includes(item));
}

export function MaterialDetailClient({ initialMaterial, initialMaterials }: { initialMaterial: Material; initialMaterials: Material[] }) {
  const router = useRouter();
  const [material, setMaterial] = useState<Material | null>(initialMaterial);
  const [allMaterials] = useState<Material[]>(initialMaterials);
  const [favoriteSlugs, setFavoriteSlugs] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [isDownloading, setIsDownloading] = useState(false);
  const [showSupport, setShowSupport] = useState(false);

  useEffect(() => {
    listMyFavorites().then(({ rows, error }) => {
      if (!error) setFavoriteSlugs(rows.map((row) => row.article_slug));
    });
  }, []);

  async function onToggleFavorite() {
    if (!material) return;
    const result = await toggleFavorite(material, favoriteSlugs);
    if (!result.ok) return setMessage(result.error);
    const articleSlug = getArticleSlug(material);
    setFavoriteSlugs((current) => result.favorited ? [...current, articleSlug] : current.filter((slug) => slug !== articleSlug));
    if (typeof result.favoriteCount === "number") setMaterial((current) => current ? { ...current, favorite_count: result.favoriteCount! } : current);
    setMessage(result.favorited ? "已收藏。" : "已取消收藏。");
  }

  async function download() {
    if (!material || isDownloading) return;
    if (material.file_url && isAndroidWechat()) {
      router.push("/membership/materials?slug=" + encodeURIComponent(getArticleSlug(material)));
      return;
    }
    setIsDownloading(true);
    setMessage("正在准备下载...");
    const result = await downloadMaterialFile(material);
    setIsDownloading(false);
    if (!result.ok) {
      if (result.membershipRequired) {
        router.push("/membership/materials?slug=" + encodeURIComponent(getArticleSlug(material)));
        setMessage("");
        return;
      }
      setMessage(result.error || "下载失败。");
      if (result.needsLogin) {
        const here = `${window.location.pathname}${window.location.search}`;
        window.setTimeout(() => router.push(`/login?redirect=${encodeURIComponent(here)}`), 800);
      }
      return;
    }

    setMaterial((current) => current ? { ...current, download_count: current.download_count + 1 } : current);
    setMessage("文件下载已开始。");
    if (shouldShowSupportCard()) setShowSupport(true);
  }

  if (!material) {
    return (
      <section className="mx-auto max-w-3xl px-5 py-20 text-center">
        <h1 className="text-2xl font-semibold text-brand-ink">没有找到这份资料</h1>
        <p className="mt-3 text-sm text-neutral-500">它可能已被移除或链接有误。</p>
        <Link href="/library" className="mt-6 inline-flex rounded-xl bg-brand-red px-6 py-3 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-brand-darkRed active:scale-[0.98]">返回资料库</Link>
      </section>
    );
  }

  const articleSlug = getArticleSlug(material);
  const isFavorite = favoriteSlugs.includes(articleSlug);
  const policyContent = material.policyBasis || material.legal_basis;
  const noticeContent = material.notices || material.downloadNote;
  const findLinkedMaterial = (reference: string) => {
    const normalized = reference.trim();
    if (!normalized) return null;
    return allMaterials.find((item) => item.slug === normalized || item.id === normalized)
      || allMaterials.find((item) => item.title === normalized)
      || allMaterials.find((item) => item.title.includes(normalized) || normalized.includes(item.title))
      || null;
  };
  const previousItems = cleanNetworkItems(material.relatedMap?.previous);
  const nextItems = cleanNetworkItems(material.relatedMap?.next);
  const previousLinks = previousItems.map(findLinkedMaterial).filter((item): item is Material => Boolean(item));
  const nextLinks = nextItems.map(findLinkedMaterial).filter((item): item is Material => Boolean(item));
  const hasKnowledgeNetwork = previousLinks.length > 0 || nextLinks.length > 0;

  return (
    <section className="mx-auto max-w-5xl px-5 py-8 lg:px-8 lg:py-10">
      <Link href="/library" className="inline-block text-sm font-medium text-neutral-600 transition-colors duration-150 hover:text-brand-red">
        返回资料库
      </Link>

      <article className="mt-5 overflow-hidden rounded-2xl border border-brand-line bg-white shadow-soft">
        <div className="bg-[#f8f7f4] p-6 md:p-8">
          <div className="flex flex-wrap gap-2">
            <span className="rounded-xl border border-[#dbc6c9] bg-[#f4e9ea] px-3 py-1.5 text-sm font-semibold text-brand-red">{material.file_type}</span>
            <span className="rounded-xl border border-brand-line bg-white px-3 py-1.5 text-sm text-neutral-600">{material.topic || material.category}</span>
            {material.stage && material.stage !== (material.topic || material.category) ? <span className="rounded-xl border border-brand-line bg-white px-3 py-1.5 text-sm text-neutral-600">{material.stage}</span> : null}
          </div>

          <h1 className="material-title mt-6 max-w-4xl text-3xl font-semibold leading-[1.18] tracking-tight text-brand-ink md:text-4xl">
            {displayMaterialTitle(material.title)}
          </h1>
          {hasKnowledgeContent(material.description) ? (
            <p className="mt-5 max-w-3xl text-base leading-8 text-neutral-600">{material.description}</p>
          ) : null}

          <div className="mt-7 flex flex-wrap gap-3">
            <button type="button" onClick={() => void download()} disabled={isDownloading || !material.file_url} className="disabled:cursor-not-allowed disabled:opacity-50 rounded-xl border border-[#eee1c7] bg-[#fff9ec] px-7 py-3 text-sm font-medium text-[#80612e] transition-[background-color,transform] duration-150 hover:border-[#e3c98f] hover:bg-[#fff1d2] active:scale-[0.98]">
              {isDownloading ? "下载中…" : material.file_url ? "下载" : "暂无文件"}
            </button>
            <button type="button" onClick={onToggleFavorite} className={`rounded-xl border px-6 py-3 text-sm transition-transform duration-150 active:scale-[0.98] ${isFavorite ? "border-[#c79b52] bg-[#fff8e8] text-[#8a6b50]" : "border-brand-line bg-white text-neutral-600"}`}>
              {isFavorite ? "已收藏" : "收藏资料"}
            </button>
          </div>

          {message ? <p className="mt-5 rounded-2xl bg-[#fffaf1] px-4 py-3 text-sm text-[#7a633f]">{message}</p> : null}
          {showSupport && material ? <SupportCard material={material} onClose={() => setShowSupport(false)} /> : null}

          <div className="mt-7 grid gap-x-6 gap-y-4 rounded-2xl border border-brand-line bg-white p-5 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <p className="text-xs text-neutral-400">文件名</p>
              <p className="mt-1 break-all font-medium text-neutral-700">{material.file_name || "暂无文件名"}</p>
            </div>
            <div>
              <p className="text-xs text-neutral-400">更新时间</p>
              <p className="mt-1 font-medium text-neutral-700">{formatDisplayDay(material.updated_at)}</p>
            </div>
            <div>
              <p className="text-xs text-neutral-400">所属专题</p>
              <p className="mt-1 font-medium text-neutral-700">{material.topic || material.category}</p>
            </div>
            {material.download_count > 0 ? (
              <div>
                <p className="text-xs text-neutral-400">下载数</p>
                <p className="mt-1 font-medium text-neutral-700">{material.download_count}</p>
              </div>
            ) : null}
            {material.favorite_count > 0 ? (
              <div>
                <p className="text-xs text-neutral-400">收藏数</p>
                <p className="mt-1 font-medium text-neutral-700">{material.favorite_count}</p>
              </div>
            ) : null}
          </div>
        </div>

        <div className="px-4 pb-6 sm:px-6 md:px-8">
          <section aria-labelledby="material-card-heading" className="rounded-2xl border border-brand-line bg-white p-4 sm:p-6">
            <h2 id="material-card-heading" className="mb-4 text-sm font-medium text-neutral-600">资料卡</h2>
            <div className="flex items-start gap-4">
              <span className="grid min-h-16 w-16 shrink-0 place-items-center rounded-xl bg-neutral-100 text-xs font-semibold text-slate-700" aria-label="文件类型">
                {material.file_name?.match(/\.([a-z0-9]{2,5})$/i)?.[1].toUpperCase() || material.file_type || "资料"}
              </span>
              <div className="min-w-0">
                <p className="break-words text-lg font-semibold text-brand-ink">{displayMaterialTitle(material.title)}</p>
                {hasKnowledgeContent(material.scenarios) ? <div className="mt-1 text-sm leading-6 text-neutral-600">{blocks(material.scenarios)}</div> : null}
              </div>
            </div>
            <dl className="mt-4 divide-y divide-brand-line border-t border-brand-line text-sm leading-6">
              {hasKnowledgeContent(policyContent) ? <MaterialCardRow label="制度依据">{policyLinks(policyContent!)}</MaterialCardRow> : null}
              <MaterialCardRow label="资料性质">{material.file_url ? "下载资料" : "在线资料"} · {material.topic || material.category}</MaterialCardRow>
              {hasKnowledgeContent(noticeContent) || hasKnowledgeContent(material.process) || hasKnowledgeContent(material.faq) ? (
                <MaterialCardRow label="配套内容">
                  {[[noticeContent, "填写说明与注意事项"], [material.process, "工作流程"], [material.faq, "常见问题"]].map(([content, label]) => hasKnowledgeContent(content) ? (
                    <details key={label} className="py-1">
                      <summary className="cursor-pointer font-medium">{label}</summary>
                      <div className="mt-2 text-neutral-600">{blocks(content)}</div>
                    </details>
                  ) : null)}
                </MaterialCardRow>
              ) : null}
              <MaterialCardRow label="最近更新">{formatDisplayDay(material.updated_at)}</MaterialCardRow>
            </dl>
            {hasKnowledgeContent(material.note) ? <aside className="mt-4 rounded-xl bg-neutral-100 p-4 text-sm leading-6 text-neutral-700">
              <p className="mb-1 font-semibold text-brand-ink">使用提示</p>{blocks(material.note)}
            </aside> : null}
            {hasKnowledgeNetwork ? <section id="knowledge-network" className="mt-4 border-t border-brand-line pt-4">
              <h3 className="text-sm font-semibold text-brand-ink">知识网络</h3>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                {previousLinks.length ? <NetworkList title="上一步工作" items={previousLinks} /> : null}
                {nextLinks.length ? <NetworkList title="下一步工作" items={nextLinks} /> : null}
              </div>
            </section> : null}
          </section>
        </div>
      </article>
    </section>
  );
}

function MaterialCardRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2 py-3 sm:grid-cols-[7rem_minmax(0,1fr)]">
      <dt className="text-neutral-500">{label}</dt>
      <dd className="min-w-0 break-words text-brand-ink">{children}</dd>
    </div>
  );
}

function NetworkList({ title, items }: { title: string; items: Material[] }) {
  return (
    <div className="min-w-0">
      <h4 className="text-sm font-medium text-neutral-600">{title}</h4>
      <ul className="mt-2 grid gap-2 break-words text-sm">
        {items.map((item) => (
          <li key={item.slug || item.id}>
            <Link href={`/materials/${item.slug || item.id}`} className="text-brand-red transition-colors duration-150 hover:text-brand-darkRed">{displayMaterialTitle(item.title)}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function displayMaterialTitle(title: string) {
  return title.replace(/^【小宣资料库】\s*/, "").trim();
}

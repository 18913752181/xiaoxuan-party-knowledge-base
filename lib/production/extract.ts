import { createHash } from "node:crypto";
import { canonicalUrl, categories } from "./types";

export function plainText(html: string) {
  return html.replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/gi, " ").replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ").trim();
}
export function extractMetadata(html: string, url: string) {
  const meta = new Map<string, string>();
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const attrs = new Map(Array.from(tag.matchAll(/([\w:-]+)\s*=\s*["']([^"']*)["']/g), (m) => [m[1].toLowerCase(), m[2]]));
    const key = attrs.get("name") || attrs.get("property");
    if (key && attrs.get("content")) meta.set(key.toLowerCase(), plainText(attrs.get("content")!));
  }
  const title = meta.get("og:title") || plainText(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");
  const summary = meta.get("description") || meta.get("og:description") || "";
  const date = meta.get("pubdate") || meta.get("publishdate") || meta.get("article:published_time") || meta.get("date") || "";
  return {
    url, title: title.slice(0, 180), summary: summary.slice(0, 500),
    publisher: (meta.get("source") || meta.get("author") || "").slice(0, 120),
    published_date: date.slice(0, 50),
    file_type: (title.match(/\.(docx?|xlsx?|pdf|pptx?)\b/i)?.[1] || "").toUpperCase(),
    content_hash: createHash("sha256").update(plainText(html).slice(0, 100_000)).digest("hex")
  };
}
export function extractLinks(html: string, base: string, hosts: readonly string[]) {
  const links = new Map<string, string>();
  for (const match of Array.from(html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'<>]+)["'][^>]*>([\s\S]*?)<\/a>/gi))) {
    const title = plainText(match[2]);
    if (title.length < 6 || !/(党|组织|换届|选举|条例|规定|清单|廉政|巡察|台账)/.test(title)) continue;
    if (/首页|登录|注册|下载中心|关于我们|联系我们/.test(title)) continue;
    try {
      const url = canonicalUrl(new URL(match[1].replace(/&amp;/g, "&"), base).href, hosts);
      if (!/\.(pdf|docx?|xlsx?|pptx?|zip)(\?|$)/i.test(url)) links.set(url, title.slice(0, 180));
    } catch { /* Out-of-scope links are ignored. */ }
  }
  return Array.from(links, ([url, title]) => ({ url, title }));
}
export function titleSimilarity(a: string, b: string) {
  const normalize = (text: string) => text.toLowerCase().replace(/[^a-z0-9\u3400-\u9fff]/g, "");
  const tokens = (text: string) => new Set(Array.from({ length: Math.max(0, text.length - 1) }, (_, i) => text.slice(i, i + 2)));
  const left = tokens(normalize(a)), right = tokens(normalize(b));
  if (!left.size || !right.size) return 0;
  return Array.from(left).filter((value) => right.has(value)).length / new Set([...Array.from(left), ...Array.from(right)]).size;
}
export function ruleAnalysis(title: string, summary: string, authoritative: boolean, weights: Record<string, number>) {
  const text = title + " " + summary;
  const selected = categories.map((row) => ({ row, matches: [row[0], ...row.slice(2)].filter((keyword) => text.includes(keyword)) }))
    .sort((a, b) => b.matches.length - a.matches.length)[0];
  const scores = { authority: authoritative ? 85 : 35, practicality: selected.matches.length ? 75 : 35, recency: 30, completeness: summary.length >= 80 ? 70 : 25 };
  const total = Object.values(weights).reduce((sum, value) => sum + value, 0) || 100;
  const score = Object.entries(scores).reduce((sum, [key, value]) => sum + value * (weights[key] || 0), 0) / total;
  return {
    category: selected.matches.length ? selected.row[0] : categories[10][0],
    topic: selected.matches.length ? selected.row[1] : categories[10][1],
    tags: selected.matches.slice(0, 6), scores, score: Math.round(score),
    analysis: "规则初筛。时效性及法规依据待人工核验；评分仅影响审核顺序。", analysis_method: "rules"
  };
}

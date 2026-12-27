import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { beijingMonthRange } from "@/lib/beijing-month";
import type { ContentUnit } from "@/lib/content-units";

export async function previousDownloads(start: string, end: string, slug?: string) {
  const counts = new Map<string, number>();
  try {
    const db = getSupabaseAdmin();
    const size = 500;
    let cursor: string | undefined;
    for (;;) {
      let query = db.from("downloads").select("id,article_slug")
        .gte("created_at", start).lt("created_at", end).order("id").limit(size);
      if (slug) query = query.eq("article_slug", slug);
      if (cursor) query = query.gt("id", cursor);
      const { data, error } = await query;
      if (error) throw error;
      for (const row of data) counts.set(row.article_slug, (counts.get(row.article_slug) ?? 0) + 1);
      if (data.length < size) return counts;
      cursor = data[data.length - 1].id;
    }
  } catch (error) {
    console.error("Monthly download history unavailable", error);
    return new Map<string, number>();
  }
}

export async function topMonthlyTopics(units: ContentUnit[], now: Date) {
  const { start, end } = beijingMonthRange(now);
  const history = units.some(unit => !unit.meta.monthlyDownloads)
    ? await previousDownloads(start, end)
    : new Map<string, number>();
  const totals = new Map<string, number>();
  for (const { meta } of units) {
    const name = meta.topic || meta.category;
    if (!name) continue;
    const count = meta.monthlyDownloads
      ? (meta.monthlyDownloads.start === start ? meta.monthlyDownloads.count : 0)
      : history.get(meta.slug) ?? 0;
    totals.set(name, (totals.get(name) ?? 0) + count);
  }
  return Array.from(totals)
    .sort(([a, totalA], [b, totalB]) => totalB - totalA || a.localeCompare(b, "zh-CN"))
    .slice(0, 5).map(([name]) => name);
}

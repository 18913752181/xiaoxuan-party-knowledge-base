import { topMonthlyTopics } from "@/lib/monthly-downloads";
import type { Metadata } from "next";
import { ResourceLibrary } from "@/components/ResourceLibrary";
import { contentUnitToMaterialSummary, listContentUnits } from "@/lib/content-units";

// Production materials live in the shared content volume, not in the image
// used at build time. Render at request time so this page never falls back to
// the repository's smaller seed set after a deployment.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "资料库首页",
  description: "按专题、文件类型和使用场景查找工作模板、制度文件与填写说明。",
  alternates: { canonical: "/library" },
  openGraph: {
    title: "资料库首页 | 小宣资料库",
    description: "按专题查找可直接使用的工作模板、制度文件与填写说明。",
    url: "/library"
  }
};

export default async function LibraryPage() {
  const units = await listContentUnits();
  const materials = units.map(contentUnitToMaterialSummary);
  const now = Date.now();
  const chinaOffset = 8 * 60 * 60 * 1000;
  const chinaMonday = new Date(now + chinaOffset);
  chinaMonday.setUTCDate(chinaMonday.getUTCDate() - (chinaMonday.getUTCDay() + 6) % 7);
  chinaMonday.setUTCHours(0, 0, 0, 0);
  const weekStart = chinaMonday.getTime() - chinaOffset;
  const weeklyUpdateCount = materials.filter(({ updated_at }) => {
    const updated = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(updated_at) ? updated_at + "T00:00:00+08:00" : updated_at);
    return updated >= weekStart && updated <= now;
  }).length;
  const frequentTopics = await topMonthlyTopics(units, new Date(now));
  return <ResourceLibrary frequentTopics={frequentTopics} initialMaterials={materials} weeklyUpdateCount={weeklyUpdateCount} />;
}

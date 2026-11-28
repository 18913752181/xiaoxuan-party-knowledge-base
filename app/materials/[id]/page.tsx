import { notFound } from "next/navigation";
import { MaterialDetailClient } from "@/components/MaterialDetailClient";
import {
  contentUnitToMaterial,
  getContentUnitBySlug,
  listContentUnits,
} from "@/lib/content-units";

export const revalidate = 300;

export default async function MaterialDetailPage({ params }: { params: { id: string } }) {
  const slug = params.id.replace(/^content-/, "");
  const unit = await getContentUnitBySlug(slug);
  if (!unit) notFound();
  const references = [...unit.relatedMap.previous, ...unit.relatedMap.next]
    .map((value) => value.trim()).filter((value) => value && !["无", "暂无", "待补充"].includes(value));
  const units = references.length ? await listContentUnits() : [];
  const resolveLinks = (items: string[]) => items.flatMap((value) => {
    const reference = value.trim();
    if (!reference || ["无", "暂无", "待补充"].includes(reference)) return [];
    const linked = units.find((item) => item.slug === reference)
      || units.find((item) => item.meta.title === reference)
      || units.find((item) => item.meta.title.includes(reference) || reference.includes(item.meta.title));
    return linked ? [{ slug: linked.slug, title: linked.meta.title }] : [];
  });

  return (
    <MaterialDetailClient
      initialMaterial={contentUnitToMaterial(unit)}
      previousLinks={resolveLinks(unit.relatedMap.previous)}
      nextLinks={resolveLinks(unit.relatedMap.next)}
    />
  );
}

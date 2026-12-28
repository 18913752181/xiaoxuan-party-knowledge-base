import { notFound } from "next/navigation";
import AnnualMaterialReader from "@/components/AnnualMaterialReader";
import { MaterialDetailClient } from "@/components/MaterialDetailClient";
import {
  contentUnitToMaterial,
  getContentUnitBySlug,
  listContentUnits,
} from "@/lib/content-units";
import { getMaterialEntitlement } from "@/lib/material-access";
import { getServerSession } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function MaterialDetailPage({ params }: { params: { id: string } }) {
  const slug = params.id.replace(/^content-/, "");
  const [unit, session] = await Promise.all([getContentUnitBySlug(slug), getServerSession()]);
  if (!unit) notFound();
  const material = contentUnitToMaterial(unit);

  if (session) {
    try {
      const entitlement = await getMaterialEntitlement(session.user.id);
      if (material.file_url && entitlement.memberActive && entitlement.canDownload && entitlement.planCode === "annual") {
        return (
          <AnnualMaterialReader
            slug={slug}
            title={material.title}
            fileName={material.file_name || `${material.title}.pdf`}
          />
        );
      }
    } catch (error) {
      console.error("Annual material preview access check failed", error);
    }
  }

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
      initialMaterial={material}
      previousLinks={resolveLinks(unit.relatedMap.previous)}
      nextLinks={resolveLinks(unit.relatedMap.next)}
    />
  );
}

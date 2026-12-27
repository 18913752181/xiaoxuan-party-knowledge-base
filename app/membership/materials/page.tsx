
import { notFound } from "next/navigation";
import { contentUnitToMaterialSummary, getContentUnitBySlug, getContentUnitDownloadFilePath } from "@/lib/content-units";
import MaterialPurchaseCheckout from "@/components/MaterialPurchaseCheckout";
import { supportsMaterialPreview } from "@/lib/material-preview";
import { availableBundleSlugs, getMaterialBundle } from "@/lib/material-bundles";

export const metadata = { title: "资料详情" };

export const dynamic = "force-dynamic";

export default async function MaterialPurchasePage({ searchParams }: { searchParams: { slug?: string } }) {
  const slug = searchParams.slug;
  if (typeof slug !== "string" || !slug || slug.length > 255) notFound();
  const bundle = await getMaterialBundle(slug);
  const bundlePreview = bundle && { name: bundle.name, price: (bundle.amountTotal / 100).toFixed(2),
    count: bundle.live ? (await availableBundleSlugs(bundle)).length : bundle.materials.length, live: bundle.live };
  const sample = bundle?.materials.find(entry => entry.slug === slug);
  const unit = await getContentUnitBySlug(slug);
  if (!unit && bundlePreview && !bundlePreview.live && sample) {
    return <MaterialPurchaseCheckout material={{ id: slug, slug, title: sample.title, file_type: sample.fileType,
      category: bundlePreview.name, description: "", file_url: "", file_size: "", updated_at: "",
      member_only: false, download_count: 0, favorite_count: 0 }} bundlePreview={bundlePreview} />;
  }
  if (!unit || unit.meta.status !== "published") notFound();
  const material = contentUnitToMaterialSummary(unit);
  if (!material.file_url) notFound();
  const file = await getContentUnitDownloadFilePath(slug);
  return <MaterialPurchaseCheckout material={material} hasPreview={Boolean(file && supportsMaterialPreview(file.path))} bundlePreview={bundlePreview} />;
}

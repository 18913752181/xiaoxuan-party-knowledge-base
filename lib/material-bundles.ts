import "server-only";
import bundles from "@/lib/material-bundle-preview.json";
import { listContentUnits, getContentUnitDownloadFilePath } from "@/lib/content-units";

const products = [
  { ...bundles[0], key: "election", amountTotal: 2990 },
  { ...bundles[1], key: "party-development", amountTotal: 3990 },
  { name: "党组织书记述职资料包", price: "29.90", materials: [], key: "secretary-report", amountTotal: 2990 },
  { name: "民主生活会资料包", price: "39.90", materials: [], key: "democratic-life", amountTotal: 3990 },
  { name: "组织生活会资料包", price: "29.90", materials: [], key: "organizational-life", amountTotal: 2990 }
];

export function materialBundleName(amountTotal: number, key?: string | null) {
  return products.find(product => product.amountTotal === amountTotal && (!key || product.key === key))?.name;
}

export async function getMaterialBundle(slug: string) {
  const live = process.env.MATERIAL_BUNDLE_SALES === "1";
  if (!live && process.env.MATERIAL_BUNDLE_PREVIEW !== "1") return undefined;
  const units = live ? await listContentUnits() : [];
  const topic = units.find(unit => unit.slug === slug)?.meta.topic;
  const product = products.find(bundle => bundle.name === topic + "资料包") ?? products.find(bundle => bundle.materials.some(material => material.slug === slug));
  if (!product) return undefined;
  const published = units.filter(unit => unit.meta.topic + "资料包" === product.name);
  const slugs = new Set([...product.materials.map(item => item.slug), ...published.map(unit => unit.slug)]);
  return { ...product, live, slugs: Array.from(slugs) };
}

export async function availableBundleSlugs(bundle: NonNullable<Awaited<ReturnType<typeof getMaterialBundle>>>) {
  const results = await Promise.all(bundle.slugs.map(async slug =>
    (await getContentUnitDownloadFilePath(slug)) ? slug : null
  ));
  return results.filter((slug): slug is string => slug !== null);
}

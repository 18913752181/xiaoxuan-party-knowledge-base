import "server-only";
import bundles from "@/lib/material-bundle-preview.json";
import { getContentUnitDownloadFilePath } from "@/lib/content-units";

const products = [
  { ...bundles[0], key: "election", amountTotal: 2990 },
  { ...bundles[1], key: "party-development", amountTotal: 3990 }
];

export function materialBundleName(amountTotal: number) {
  return products.find(product => product.amountTotal === amountTotal)?.name;
}

export function getMaterialBundle(slug: string) {
  const live = process.env.MATERIAL_BUNDLE_SALES === "1";
  if (!live && process.env.MATERIAL_BUNDLE_PREVIEW !== "1") return undefined;
  const product = products.find(bundle => bundle.materials.some(material => material.slug === slug));
  return product && { ...product, live };
}

export async function availableBundleSlugs(bundle: NonNullable<ReturnType<typeof getMaterialBundle>>) {
  const results = await Promise.all(bundle.materials.map(async ({ slug }) =>
    (await getContentUnitDownloadFilePath(slug)) ? slug : null
  ));
  return results.filter((slug): slug is string => slug !== null);
}

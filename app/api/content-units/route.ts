import { NextResponse } from "next/server";
import { contentUnitToMaterialSummary, listContentUnits } from "@/lib/content-units";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const units = (await listContentUnits()).filter((unit) => !unit.meta.hidden && unit.meta.status === "published");
  return NextResponse.json(units.map(contentUnitToMaterialSummary), {
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

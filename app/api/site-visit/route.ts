import { NextResponse } from "next/server";
import { beijingDay } from "@/lib/beijing-day";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (request.headers.get("sec-fetch-site") === "cross-site" ||
      (origin && new URL(origin).host !== request.headers.get("host"))) {
    return new NextResponse(null, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  if (typeof body?.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.id)) {
    return new NextResponse(null, { status: 400 });
  }
  try {
    const { error } = await getSupabaseAdmin().from("daily_site_visitors")
      .upsert({ visit_date: beijingDay().date, visitor_id: body.id }, { ignoreDuplicates: true });
    return new NextResponse(null, { status: error ? 503 : 204 });
  } catch {
    return new NextResponse(null, { status: 503 });
  }
}


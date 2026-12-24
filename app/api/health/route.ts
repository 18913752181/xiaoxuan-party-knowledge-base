import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "xiaoxuan-party-knowledge-base",
    gzhFormatterVersion: "2026.12.24-ordinary-emphasis",
  });
}

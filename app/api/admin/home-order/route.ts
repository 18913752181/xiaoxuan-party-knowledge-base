import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { withAdmin } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";
const directory = path.join(process.cwd(), "data");
const file = path.join(directory, "admin-home-order.json");
const headers = { "Cache-Control": "private, no-store" };

export const GET = withAdmin(async () => {
  try {
    const order = JSON.parse(await readFile(file, "utf8"));
    return NextResponse.json({ order }, { headers });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return NextResponse.json({ order: null }, { headers });
    }
    return NextResponse.json({ error: "暂时无法读取排序" }, { status: 503, headers });
  }
});

export const PUT = withAdmin(async (request: Request) => {
  const body = await request.json().catch(() => null);
  const order: unknown = body?.order;
  if (!Array.isArray(order) || order.length < 1 || order.length > 100 ||
      order.some((item) => typeof item !== "string" || !/^\/(?:[a-z0-9-]+\/)*[a-z0-9-]*$/.test(item) || item.length > 160) ||
      new Set(order).size !== order.length) {
    return NextResponse.json({ error: "排序数据无效" }, { status: 400, headers });
  }
  const temporary = file + "." + randomUUID();
  try {
    await mkdir(directory, { recursive: true });
    await writeFile(temporary, JSON.stringify(order), { flag: "wx" });
    await rename(temporary, file);
    return NextResponse.json({ ok: true }, { headers });
  } catch {
    await rm(temporary, { force: true }).catch(() => {});
    return NextResponse.json({ error: "排序保存失败，请重试" }, { status: 503, headers });
  }
});

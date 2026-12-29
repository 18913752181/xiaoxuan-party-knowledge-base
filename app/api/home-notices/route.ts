import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireAdmin, withAuthCookies } from "@/lib/admin-auth";
import { defaultNotices, parseNotices } from "@/lib/home-notices";

export const dynamic = "force-dynamic";
const directory = path.join(process.cwd(), "data");
const file = path.join(directory, "home-notices.json");

export async function GET() {
  try {
    return NextResponse.json(parseNotices(JSON.parse(await readFile(file, "utf8"))));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return NextResponse.json(defaultNotices);
    return NextResponse.json({ error: "公告读取失败" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const check = await requireAdmin();
  if (!check.ok) return check.response;
  const reply = (data: unknown, status = 200) => withAuthCookies(check.session, NextResponse.json(data, { status }));
  let notices;
  try {
    notices = parseNotices(await request.json());
  } catch (error) {
    return reply({ error: error instanceof Error ? error.message : "公告格式错误" }, 400);
  }
  const temporary = file + "." + randomUUID() + ".tmp";
  try {
    await mkdir(directory, { recursive: true });
    await writeFile(temporary, JSON.stringify(notices), { flag: "wx" });
    await rename(temporary, file);
    return reply(notices);
  } catch {
    return reply({ error: "保存失败，请重试" }, 500);
  } finally {
    await rm(temporary, { force: true }).catch(() => {});
  }
}

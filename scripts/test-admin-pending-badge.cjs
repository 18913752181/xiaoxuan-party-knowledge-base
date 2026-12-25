const fs = require("fs");
const path = require("path");
const { spawn, spawnSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const TEST_ROOT = path.join(ROOT, "tmp", "admin-badge-test");
const PORT = 7107;
const URL = `http://127.0.0.1:${PORT}/admin`;
const SHOT = path.join(ROOT, "preview-checks", "admin-pending-badge.png");
const BROWSER = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const requiredLinks = [
  "/admin/gzh-editor",
  "/admin/production",
  "/admin/work-cat",
  "/admin/dimmo-expressions",
  "/admin/education-bases",
  "/admin/new",
  "/admin/materials",
  "/admin/topics",
  "/admin/work-panorama",
  "/admin/questions",
  "/admin/orders",
  "/admin/stats"
];

function write(relative, content) {
  const target = path.join(TEST_ROOT, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, "utf8");
}

function question(id, status) {
  return {
    id,
    question: `模拟问题 ${id}`,
    submittedAt: "2026-12-21T12:00:00.000Z",
    answer: status === "processed" ? "模拟回答" : "",
    isPublic: false,
    status,
    updatedAt: "2026-12-21T12:00:00.000Z",
    visitorAnswers: []
  };
}

function setQuestions(rows) {
  write("data/questions.json", `${JSON.stringify(rows, null, 2)}\n`);
}

function prepare() {
  write("package.json", JSON.stringify({ private: true }, null, 2));
  write("next.config.mjs", "export default {};\n");
  write("postcss.config.mjs", fs.readFileSync(path.join(ROOT, "postcss.config.mjs"), "utf8"));
  write("tailwind.config.ts", `import type { Config } from "tailwindcss";\nexport default { content: ["./app/**/*.{js,ts,jsx,tsx}", "./components/**/*.{js,ts,jsx,tsx}"], theme: { extend: {} }, plugins: [] } satisfies Config;\n`);
  write("tsconfig.json", JSON.stringify({ compilerOptions: { baseUrl: ".", paths: { "@/*": ["./*"] }, jsx: "preserve" }, include: ["**/*.ts", "**/*.tsx"] }, null, 2));
  write("app/layout.tsx", `import "./globals.css";\nexport default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="zh-CN"><body>{children}</body></html>; }\n`);
  write("app/page.tsx", "export default function Home() { return null; }\n");
  write("app/globals.css", fs.readFileSync(path.join(ROOT, "app", "globals.css"), "utf8"));
  write("app/admin/page.tsx", fs.readFileSync(path.join(ROOT, "app", "admin", "page.tsx"), "utf8"));
  write("components/admin/PendingQuestionBadge.tsx", fs.readFileSync(path.join(ROOT, "components", "admin", "PendingQuestionBadge.tsx"), "utf8"));
  write("lib/questions.ts", fs.readFileSync(path.join(ROOT, "lib", "questions.ts"), "utf8"));
  write("app/api/admin/questions/route.ts", `import { promises as fs } from "fs";\nimport path from "path";\nimport { NextResponse } from "next/server";\nimport { listQuestions } from "@/lib/questions";\n\nexport const dynamic = "force-dynamic";\n\nexport async function GET() {\n  try {\n    await fs.access(path.join(process.cwd(), "data", "questions-api-failure"));\n    return NextResponse.json({ error: "模拟接口故障" }, { status: 500 });\n  } catch {}\n  return NextResponse.json(await listQuestions());\n}\n`);
  write("app/api/admin/home-order/route.ts", `import { NextResponse } from "next/server";\nexport async function GET() { return NextResponse.json({ order: [] }); }\n`);
  write("app/api/admin/business-overview/route.ts", `import { NextResponse } from "next/server";\nexport async function GET() { return NextResponse.json({ totalUsers: 0, totalRevenueCents: 0, today: {}, week: {}, month: {} }); }\n`);
  setQuestions([question("pending-1", "pending"), question("pending-2", "pending"), question("processed-1", "processed")]);
  fs.rmSync(path.join(TEST_ROOT, "data", "questions-api-failure"), { force: true });
}

async function waitForServer(child, logs) {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`测试服务器提前退出：\n${logs.join("")}`);
    try {
      const response = await fetch(URL, { cache: "no-store" });
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`等待测试服务器超时：\n${logs.join("")}`);
}

async function readPage() {
  const response = await fetch(`${URL}?test=${Date.now()}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`后台页面返回 ${response.status}`);
  return response.text();
}

function assertContentBoxes(html, scenario) {
  if (!html.includes("资料管理中心")) throw new Error(`${scenario}：页面标题缺失`);
  for (const href of requiredLinks) {
    if (!html.includes(`href="${href}"`)) throw new Error(`${scenario}：内容框入口 ${href} 缺失`);
  }
}

function renderWithBrowser(screenshot) {
  const args = [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--no-first-run",
    "--window-size=1280,900",
    "--virtual-time-budget=3000",
    `--user-data-dir=${path.join(TEST_ROOT, ".edge-profile")}`,
    "--dump-dom"
  ];
  if (screenshot) args.push(`--screenshot=${screenshot}`);
  args.push(`${URL}?browser=${Date.now()}`);
  const result = spawnSync(BROWSER, args, {
    timeout: 60000,
    windowsHide: true,
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024
  });
  if (result.error || result.status !== 0 || !result.stdout) {
    throw new Error(`浏览器渲染失败：${result.error || result.stderr || result.status}`);
  }
  if (screenshot && !fs.existsSync(screenshot)) throw new Error("浏览器截图未生成");
  return result.stdout;
}

function stopServer(child) {
  if (child.exitCode !== null) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
  } else {
    child.kill("SIGTERM");
  }
}

async function main() {
  prepare();
  const logs = [];
  const localNextBin = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");
  const nextBin = fs.existsSync(localNextBin)
    ? localNextBin
    : path.resolve(ROOT, "..", "..", "node_modules", "next", "dist", "bin", "next");
  const child = spawn(process.execPath, [nextBin, "dev", "--hostname", "127.0.0.1", "--port", String(PORT)], {
    cwd: TEST_ROOT,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  });
  child.stdout.on("data", (chunk) => logs.push(chunk.toString()));
  child.stderr.on("data", (chunk) => logs.push(chunk.toString()));

  try {
    await waitForServer(child, logs);
    const initialHtml = await readPage();
    assertContentBoxes(initialHtml, "首次服务端渲染");
    if (initialHtml.includes("个未处理问题")) throw new Error("辅助角标不应阻塞或依赖首屏服务端渲染");
    console.log("通过：首屏 HTML 不依赖问题接口，全部资料管理入口已直接输出。");

    fs.mkdirSync(path.dirname(SHOT), { recursive: true });
    const pendingDom = renderWithBrowser(SHOT);
    assertContentBoxes(pendingDom, "正常浏览器渲染");
    if (!pendingDom.includes("2 个未处理问题")) throw new Error("两条待处理问题时未显示数量 2");
    if (pendingDom.includes("3 个未处理问题")) throw new Error("角标错误地包含了已处理问题");
    console.log("通过：正常接口下，两条待处理＋一条已处理时角标显示 2，内容框完整。");

    write("data/questions-api-failure", "模拟持续故障\n");
    const failureHtml = await readPage();
    assertContentBoxes(failureHtml, "问题接口故障时的服务端渲染");
    const failureDom = renderWithBrowser();
    assertContentBoxes(failureDom, "问题接口故障时的浏览器渲染");
    if (failureDom.includes("个未处理问题")) throw new Error("接口故障时应仅隐藏角标");
    console.log("通过：问题接口返回 500 时，全部内容框仍在，仅辅助角标隐藏。");
  } finally {
    stopServer(child);
  }
}

main().then(() => {
  console.log("验证完成：测试服务器已停止，真实 data/questions.json 未改动。");
}).catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});

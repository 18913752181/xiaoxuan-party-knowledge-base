import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { access, copyFile, mkdir, mkdtemp, readFile, rename, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const cacheRoot = path.join(process.cwd(), "data", "material-document-previews");
const pending = new Map<string, Promise<Buffer>>();
let queue: Promise<unknown> = Promise.resolve();

async function officeConverter() {
  if (process.env.LIBREOFFICE_PATH) return process.env.LIBREOFFICE_PATH;
  if (process.platform !== "win32") return "libreoffice";

  for (const directory of [process.env.ProgramW6432, process.env.ProgramFiles, process.env["ProgramFiles(x86)"]]) {
    if (!directory) continue;
    const executable = path.join(directory, "LibreOffice", "program", "soffice.com");
    try {
      await access(executable);
      return executable;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return "soffice.com";
}

/** Return a complete PDF for the annual-member reader. The source never leaves the server. */
export async function materialDocumentPreview(filePath: string) {
  const source = await stat(filePath);
  if (source.size > 30 * 1024 * 1024) throw new Error("Preview source exceeds size limit");
  if (path.extname(filePath).toLowerCase() === ".pdf") return readFile(filePath);

  const key = createHash("sha256").update(JSON.stringify(["full-pdf-v1", filePath, source.size, source.mtimeMs])).digest("hex");
  const cached = path.join(cacheRoot, key + ".pdf");
  try { return await readFile(cached); } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const existing = pending.get(key);
  if (existing) return existing;
  if (pending.size >= 4) throw new Error("Preview queue is full");

  // Keep conversions serialized so a reader page cannot exhaust server memory.
  const task = queue.then(() => renderDocumentPreview(filePath, cached));
  pending.set(key, task);
  queue = task.catch(() => {});
  try { return await task; } finally { pending.delete(key); }
}

async function renderDocumentPreview(filePath: string, cached: string) {
  const temporary = await mkdtemp(path.join(os.tmpdir(), "material-document-preview-"));
  try {
    const input = path.join(temporary, "document" + path.extname(filePath).toLowerCase());
    await copyFile(filePath, input);
    await run(await officeConverter(), [
      "-env:UserInstallation=" + pathToFileURL(path.join(temporary, "profile")).href,
      "--headless", "--convert-to", "pdf", "--outdir", temporary, input
    ], { timeout: 60_000, maxBuffer: 1024 * 1024, env: { ...process.env, LC_ALL: "C.UTF-8" } });

    const output = path.join(temporary, "document.pdf");
    const pdf = await readFile(output);
    if (pdf.subarray(0, 5).toString("ascii") !== "%PDF-") throw new Error("Document conversion did not return a PDF");
    await mkdir(cacheRoot, { recursive: true });
    const staging = cached + `.${process.pid}.tmp`;
    await copyFile(output, staging);
    await rename(staging, cached);
    return pdf;
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

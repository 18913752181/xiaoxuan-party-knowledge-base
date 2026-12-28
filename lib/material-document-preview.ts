import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { access, copyFile, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import JSZip from "jszip";

const run = promisify(execFile);
const cacheRoot = path.join(process.cwd(), "data", "material-document-previews");
const pageCacheRoot = path.join(process.cwd(), "data", "material-document-pages");
const pending = new Map<string, Promise<Buffer>>();
const pagePending = new Map<string, Promise<Buffer>>();
let queue: Promise<unknown> = Promise.resolve();
let pageQueue: Promise<unknown> = Promise.resolve();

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
  const extension = path.extname(filePath).toLowerCase();
  if (extension === ".pdf") return readFile(filePath);

  const conversionVersion = [".xls", ".xlsx"].includes(extension) ? "full-pdf-v2-fit-spreadsheet-width" : "full-pdf-v1";
  const key = createHash("sha256").update(JSON.stringify([conversionVersion, filePath, source.size, source.mtimeMs])).digest("hex");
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
    const extension = path.extname(filePath).toLowerCase();
    const spreadsheet = [".xls", ".xlsx"].includes(extension);
    let input = path.join(temporary, "document" + extension);
    await copyFile(filePath, input);
    const converter = await officeConverter();
    const options = { timeout: 60_000, maxBuffer: 1024 * 1024, env: { ...process.env, LC_ALL: "C.UTF-8" } };
    if (spreadsheet) input = await prepareSpreadsheetForPreview(input, temporary, converter, options);
    await run(converter, [
      "-env:UserInstallation=" + pathToFileURL(path.join(temporary, "pdf-profile")).href,
      "--headless", "--convert-to", spreadsheet ? "pdf:calc_pdf_Export" : "pdf", "--outdir", temporary, input
    ], options);

    const output = path.join(temporary, path.basename(input, path.extname(input)) + ".pdf");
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

async function prepareSpreadsheetForPreview(
  input: string,
  temporary: string,
  converter: string,
  options: { timeout: number; maxBuffer: number; env: NodeJS.ProcessEnv }
) {
  let workbook = input;
  if (path.extname(input).toLowerCase() !== ".xlsx") {
    await run(converter, [
      "-env:UserInstallation=" + pathToFileURL(path.join(temporary, "xlsx-profile")).href,
      "--headless", "--convert-to", "xlsx:Calc MS Excel 2007 XML", "--outdir", temporary, input
    ], options);
    workbook = path.join(temporary, "document.xlsx");
  }
  const fitted = path.join(temporary, "print.xlsx");
  await writeFile(fitted, await fitSpreadsheetToPageWidth(await readFile(workbook)));
  return fitted;
}

/** Fit every worksheet to one page wide while allowing unlimited vertical pages. */
export async function fitSpreadsheetToPageWidth(source: Buffer) {
  const zip = await JSZip.loadAsync(source);
  const worksheets = Object.keys(zip.files).filter((name) => /^xl\/worksheets\/[^/]+\.xml$/.test(name));
  for (const name of worksheets) {
    const file = zip.file(name);
    if (!file) continue;
    const xml = await file.async("string");
    zip.file(name, fitWorksheetToPageWidth(xml));
  }
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

function fitWorksheetToPageWidth(source: string) {
  let xml = source;
  const fitToPage = "<pageSetUpPr fitToPage=\"1\"/>";
  if (/<sheetPr\b[^>]*>[\s\S]*?<\/sheetPr>/.test(xml)) {
    xml = xml.replace(/<sheetPr\b[^>]*>[\s\S]*?<\/sheetPr>/, (block) => {
      if (/<pageSetUpPr\b/.test(block)) {
        return block.replace(/<pageSetUpPr\b[^>]*>/, (tag) => setEmptyElementAttributes(tag, { fitToPage: "1" }));
      }
      return block.replace(/<sheetPr\b[^>]*>/, (tag) => tag + fitToPage);
    });
  } else if (/<sheetPr\b[^>]*\/>/.test(xml)) {
    xml = xml.replace(/<sheetPr\b[^>]*\/>/, (tag) => tag.replace(/\s*\/>$/, ">") + fitToPage + "</sheetPr>");
  } else {
    xml = xml.replace(/<worksheet\b[^>]*>/, (tag) => tag + "<sheetPr>" + fitToPage + "</sheetPr>");
  }

  const pageSetup = setEmptyElementAttributes("<pageSetup/>", {
    fitToWidth: "1",
    fitToHeight: "0",
    orientation: "landscape",
    scale: null
  });
  if (/<pageSetup\b/.test(xml)) {
    xml = xml.replace(/<pageSetup\b[^>]*>(?:<\/pageSetup>)?/, (tag) => setEmptyElementAttributes(tag, {
      fitToWidth: "1",
      fitToHeight: "0",
      orientation: "landscape",
      scale: null
    }));
  } else if (xml.includes("</pageMargins>")) {
    xml = xml.replace("</pageMargins>", "</pageMargins>" + pageSetup);
  } else {
    const followingTags = ["<headerFooter", "<rowBreaks", "<colBreaks", "<drawing", "<legacyDrawing", "<tableParts", "<extLst"];
    const positions = followingTags.map((tag) => xml.indexOf(tag)).filter((position) => position >= 0);
    const insertion = positions.length ? Math.min(...positions) : xml.indexOf("</worksheet>");
    xml = xml.slice(0, insertion) + pageSetup + xml.slice(insertion);
  }
  return xml;
}

function setEmptyElementAttributes(markup: string, updates: Record<string, string | null>) {
  const opening = markup.slice(0, markup.indexOf(">") + 1);
  const name = opening.match(/^<([^\s>/]+)/)?.[1];
  if (!name) return markup;
  let attributes = opening.slice(name.length + 1, -1).replace(/\/$/, "");
  for (const [key, value] of Object.entries(updates)) {
    const pattern = new RegExp(`\\s${key}=("[^"]*"|'[^']*')`);
    attributes = attributes.replace(pattern, "");
    if (value !== null) attributes += ` ${key}="${value}"`;
  }
  return `<${name}${attributes}/>`;
}

async function temporaryPdf(pdf: Buffer) {
  const temporary = await mkdtemp(path.join(os.tmpdir(), "material-document-pages-"));
  const filePath = path.join(temporary, "document.pdf");
  await writeFile(filePath, pdf);
  return { temporary, filePath };
}

/** Mobile browsers receive the real page count instead of relying on their PDF plugin. */
export async function materialDocumentPageCount(filePath: string) {
  const pdf = await materialDocumentPreview(filePath);
  const { temporary, filePath: pdfPath } = await temporaryPdf(pdf);
  try {
    const { stdout } = await run("pdfinfo", [pdfPath], { timeout: 30_000, maxBuffer: 1024 * 1024 });
    const pages = Number(stdout.match(/^Pages:\s+(\d+)\s*$/m)?.[1] || 0);
    if (!Number.isInteger(pages) || pages < 1 || pages > 1000) throw new Error("Unsupported PDF page count");
    return pages;
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

/** Render one real page on demand so phones can scroll the entire document. */
export async function materialDocumentPage(filePath: string, page: number) {
  if (!Number.isInteger(page) || page < 1 || page > 1000) throw new Error("Invalid preview page");
  const pdf = await materialDocumentPreview(filePath);
  const key = createHash("sha256").update(pdf).digest("hex") + `-${page}`;
  const cached = path.join(pageCacheRoot, key + ".png");
  try { return await readFile(cached); } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const existing = pagePending.get(key);
  if (existing) return existing;
  if (pagePending.size >= 4) throw new Error("Page preview queue is full");

  const task = pageQueue.then(() => renderDocumentPage(pdf, page, cached));
  pagePending.set(key, task);
  pageQueue = task.catch(() => {});
  try { return await task; } finally { pagePending.delete(key); }
}

async function renderDocumentPage(pdf: Buffer, page: number, cached: string) {
  const { temporary, filePath } = await temporaryPdf(pdf);
  try {
    const output = path.join(temporary, "page");
    await run("pdftoppm", [
      "-f", String(page), "-l", String(page), "-singlefile",
      "-scale-to-x", "1200", "-scale-to-y", "-1", "-png", filePath, output
    ], { timeout: 45_000, maxBuffer: 1024 * 1024 });
    const image = await readFile(output + ".png");
    await mkdir(pageCacheRoot, { recursive: true });
    const staging = cached + `.${process.pid}.tmp`;
    await copyFile(output + ".png", staging);
    await rename(staging, cached);
    return image;
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

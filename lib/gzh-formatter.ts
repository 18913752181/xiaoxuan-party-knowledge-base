export type GzhDocument = {
  title: string;
  body: string;
  html: string;
  headings: number;
  tables: number;
  paragraphs: number;
  characters: number;
};

type Block =
  | { type: "chapter"; text: string; number?: string }
  | { type: "subheading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "steps"; items: { number: string; text: string }[] }
  | { type: "list"; items: string[] }
  | { type: "quote"; text: string }
  | { type: "table"; headers: string[]; rows: string[][] };

export const GZH_THEMES = [
  { id: "classic", name: "经典蓝", primary: "#4A86A0", secondary: "#4FB3B3", soft: "#F4F8FA", border: "#D7E5EA" },
  { id: "fresh", name: "清新绿", primary: "#398575", secondary: "#55A58D", soft: "#F2F8F5", border: "#D4E7DE" },
  { id: "party-red", name: "党建红", primary: "#B44A45", secondary: "#C46A5E", soft: "#FBF5F3", border: "#EBD8D3" },
] as const;

export type GzhTheme = (typeof GZH_THEMES)[number]["id"];

const P = "margin:0 0 20px;font-size:16px;line-height:1.9;color:#262626;letter-spacing:0.2px;";
let BLUE: string = GZH_THEMES[0].primary;
let TEAL: string = GZH_THEMES[0].secondary;
let SOFT: string = GZH_THEMES[0].soft;
let BORDER: string = GZH_THEMES[0].border;

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] || char);
}

function inline(value: string) {
  const tokens: string[] = [];
  const source = value.replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (_, bold: string, underline: string) => {
    const index = tokens.length;
    tokens.push(bold
      ? `<strong style="font-weight:700;">${escapeHtml(bold)}</strong>`
      : `<span style="color:${BLUE};border-bottom:1px solid ${BLUE};">${escapeHtml(underline)}</span>`);
    return `\u0000${index}\u0000`;
  });
  return escapeHtml(source).replace(/\u0000(\d+)\u0000/g, (_, index: string) => tokens[Number(index)]);
}

function emphasized(value: string) {
  // 只对制度名称和少量明确的关键称谓着色，避免自动加粗破坏正文层次。
  return inline(value).replace(/《([^》]+)》/g, `<span style="color:${BLUE};border-bottom:1px solid ${BLUE};">《$1》</span>`)
    .replace(/(第一责任人|主体责任|直接责任|“一岗双责”)/g, `<span style="border-bottom:1px solid ${BLUE};">$1</span>`);
}

function paragraph(value: string) {
  return `<p style="${P}">${emphasized(value)}</p>`;
}

function chapter(text: string, number: string) {
  return `<section style="margin:38px 0 24px;text-align:center;"><p style="margin:0 0 10px;font-size:22px;line-height:1.3;font-weight:700;color:#222;">${escapeHtml(number)}</p><p style="margin:0;font-size:19px;line-height:1.55;font-weight:700;color:#222;">${inline(text)}</p></section>`;
}

function subheading(text: string) {
  return `<p style="margin:28px 0 16px;font-size:17px;line-height:1.7;font-weight:700;color:#262626;">${emphasized(text)}</p>`;
}

function steps(items: { number: string; text: string }[]) {
  return `<section style="margin:6px 0 26px;">${items.map(({ number, text }) => {
    const split = /^(.{2,24}?)[：:]\s*(.+)$/.exec(text);
    const title = split ? split[1] : text;
    const description = split ? split[2] : "";
    return `<section style="display:flex;align-items:flex-start;margin:0 0 20px;"><span style="flex:0 0 34px;margin-right:12px;font-size:25px;line-height:1.35;font-weight:700;color:${TEAL};">${escapeHtml(number.padStart(2, "0"))}</span><section style="flex:1;min-width:0;"><p style="margin:0;font-size:16px;line-height:1.8;font-weight:700;color:#262626;">${emphasized(title)}</p>${description ? `<p style="margin:4px 0 0;font-size:15px;line-height:1.85;color:#777;">${emphasized(description)}</p>` : ""}</section></section>`;
  }).join("")}</section>`;
}

function numberedList(items: { number: string; text: string }[]) {
  return `<section style="margin:0 0 26px;">${items.map(({ number, text }) => `<section style="display:flex;align-items:flex-start;margin:0 0 16px;"><span style="flex:0 0 30px;margin-right:9px;font-size:16px;line-height:1.9;font-weight:700;color:${TEAL};">${escapeHtml(number)}.</span><p style="margin:0;flex:1;min-width:0;font-size:16px;line-height:1.9;color:#262626;letter-spacing:0.2px;">${emphasized(text)}</p></section>`).join("")}</section>`;
}

function list(items: string[], reference = false) {
  if (reference) {
    return `<section style="margin:0 0 24px;">${items.map((item) => `<p style="margin:0 0 9px;font-size:16px;line-height:1.8;font-weight:700;color:${TEAL};">${emphasized(item)}</p>`).join("")}</section>`;
  }
  return `<section style="margin:0 0 24px;padding:16px 18px;background:${SOFT};border-left:3px solid ${BLUE};">${items.map((item) => `<p style="margin:0 0 10px;font-size:15px;line-height:1.8;color:#4A5860;">·　${emphasized(item)}</p>`).join("")}</section>`;
}

function table(headers: string[], rows: string[][]) {
  const th = `padding:10px 8px;background:${SOFT};border:1px solid ${BORDER};color:${BLUE};font-weight:700;text-align:left;`;
  const td = "padding:10px 8px;border:1px solid #E1E1E1;vertical-align:top;";
  return `<section style="margin:0 0 24px;overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:14px;line-height:1.7;"><thead><tr>${headers.map((cell) => `<th style="${th}">${inline(cell)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${headers.map((_, index) => `<td style="${td}">${inline(row[index] || "")}</td>`).join("")}</tr>`).join("")}</tbody></table></section>`;
}

function templateCard(title: string, content: string[]) {
  return `<section style="margin:26px 0;padding:20px 18px;border:1px solid ${BORDER};background:${SOFT};"><p style="margin:0 0 16px;font-size:17px;line-height:1.7;font-weight:700;color:${BLUE};">${inline(title)}</p>${content.map((text) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.9;color:#444;white-space:pre-wrap;">${emphasized(text)}</p>`).join("")}</section>`;
}

function policyCard(title: string, content: string[]) {
  return `<section style="margin:30px 0 24px;padding:18px 2px;border-top:1px solid #DDD;border-bottom:1px solid #DDD;"><p style="margin:0 0 12px;font-size:14px;line-height:1.7;font-weight:700;color:#888;">${inline(title)}</p>${content.map((text) => `<p style="margin:0 0 9px;font-size:13px;line-height:1.85;color:#888;">${emphasized(text)}</p>`).join("")}</section>`;
}

function isTableDivider(line: string) {
  return /^\s*\|?\s*:?-{3,}/.test(line) && !/[^\s|:-]/.test(line);
}

function tableCells(line: string) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
}

function chapterMatch(line: string) {
  const arabic = /^(\d{1,2})\s+(.+)$/.exec(line);
  if (arabic) return { number: String(Number(arabic[1])), text: arabic[2].trim() };
  const chinese = /^([一二三四五六七八九十]+)[、．.]\s*(.{2,45})$/.exec(line);
  if (chinese && !/[。；;]$/.test(chinese[2])) {
    const numbers: Record<string, string> = { 一: "1", 二: "2", 三: "3", 四: "4", 五: "5", 六: "6", 七: "7", 八: "8", 九: "9", 十: "10" };
    return { number: numbers[chinese[1]] || "", text: chinese[2].trim() };
  }
  return null;
}

function isSpecialHeading(line: string) {
  const text = line.trim().replace(/[：:]$/, "");
  return /^(政策依据|制度依据|参考依据|主要依据|附件|附|材料清单|全流程材料清单|参考模板|模板|.*(?:参考模板|材料清单))$/.test(text) && text.length <= 55;
}

function isLead(text: string) {
  return /^(今天|本期|本文|本篇|接下来|下面)[，,]?(小宣|我们)?/.test(text) && text.length <= 130;
}

function isAnchor(text: string) {
  return text.length <= 65 && /(其核心|核心是|关键在于|重点是|本质上是|不能仅仅|不能只是|不是.{1,16}而是|第一责任人)/.test(text);
}

export function formatGzhArticle(source: string, titleOverride = "", theme: GzhTheme = "classic"): GzhDocument {
  const palette = GZH_THEMES.find((item) => item.id === theme) || GZH_THEMES[0];
  BLUE = palette.primary;
  TEAL = palette.secondary;
  SOFT = palette.soft;
  BORDER = palette.border;
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let title = "";
  let bodyStart = 0;
  let inTemplate = false;

  while (bodyStart < lines.length && !lines[bodyStart].trim()) bodyStart += 1;
  if (bodyStart < lines.length) {
    title = lines[bodyStart].trim().replace(/^#\s+/, "");
    bodyStart += 1;
  }

  for (let index = bodyStart; index < lines.length;) {
    const line = lines[index].trim();
    if (!line || /^(-{3}|\*{3,})$/.test(line)) { index += 1; continue; }

    if (line.includes("|") && index + 1 < lines.length && isTableDivider(lines[index + 1])) {
      const headers = tableCells(line);
      const rows: string[][] = [];
      index += 2;
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) {
        rows.push(tableCells(lines[index]));
        index += 1;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    if (line.includes("\t") && index + 1 < lines.length && lines[index + 1].includes("\t")) {
      const headers = line.split("\t").map((cell) => cell.trim());
      const rows: string[][] = [];
      index += 1;
      while (index < lines.length && lines[index].includes("\t")) {
        rows.push(lines[index].split("\t").map((cell) => cell.trim()));
        index += 1;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    if (inTemplate && /^[一二三四五六七八九十]+[、．.]/.test(line)) {
      blocks.push({ type: "subheading", text: line });
      index += 1;
      continue;
    }

    const markdownHeading = /^(#{1,6})\s+(.+)$/.exec(line);
    const plainChapter = chapterMatch(line);
    if (markdownHeading || plainChapter || isSpecialHeading(line)) {
      const level = markdownHeading?.[1].length || 2;
      const text = markdownHeading?.[2].trim() || plainChapter?.text || line.replace(/[:：]$/, "");
      const number = plainChapter?.number || String(blocks.filter((block) => block.type === "chapter").length + 1);
      blocks.push(level >= 3 && !isSpecialHeading(line)
        ? { type: "subheading", text }
        : { type: "chapter", text, number });
      inTemplate = !/(政策依据|制度依据|参考依据|主要依据)/.test(text) && /(附件|材料清单|模板)/.test(text);
      index += 1;
      continue;
    }

    const bullet = /^[-*+]\s+(.+)$/.exec(line);
    if (bullet) {
      const items: string[] = [];
      while (index < lines.length) {
        const item = /^[-*+]\s+(.+)$/.exec(lines[index].trim());
        if (!item) break;
        items.push(item[1]);
        index += 1;
      }
      blocks.push({ type: "list", items });
      continue;
    }

    if (/^>\s?/.test(line)) {
      blocks.push({ type: "quote", text: line.replace(/^>\s?/, "") });
      index += 1;
      continue;
    }

    if (/^\d+[.、]\s*.+/.test(line) || /^第[一二三四五六七八九十]+步[：:]/.test(line)) {
      const items: { number: string; text: string }[] = [];
      const chineseNumbers: Record<string, string> = { 一: "1", 二: "2", 三: "3", 四: "4", 五: "5", 六: "6", 七: "7", 八: "8", 九: "9", 十: "10" };
      while (index < lines.length) {
        const current = lines[index].trim();
        const item = /^(\d+)[.、]\s*(.+)$/.exec(current);
        const operation = /^第([一二三四五六七八九十]+)步[：:]\s*(.+)$/.exec(current);
        if (item) items.push({ number: item[1], text: item[2] });
        else if (operation) {
          const description = lines[index + 1]?.trim() || "";
          items.push({ number: chineseNumbers[operation[1]] || "", text: `${operation[2]}：${description}` });
          index += 1;
        } else break;
        index += 1;
      }
      blocks.push({ type: "steps", items });
      continue;
    }

    if (/^（[一二三四五六七八九十]+）/.test(line) || (line.endsWith("？") && line.length <= 40)) {
      blocks.push({ type: "subheading", text: line });
      index += 1;
      continue;
    }

    blocks.push({ type: "paragraph", text: line.replace(/^#\s+/, "") });
    index += 1;
  }

  const htmlBlocks: string[] = [];
  let seenChapter = false;
  let paragraphs = 0;
  let anchors = 0;

  for (let index = 0; index < blocks.length;) {
    const block = blocks[index];
    if (block.type === "chapter") {
      seenChapter = true;
      const special = /(政策依据|制度依据|参考依据|主要依据)/.test(block.text);
      const template = !special && /(附件|材料清单|模板)/.test(block.text);
      if (special || template) {
        const content: string[] = [];
        index += 1;
        while (index < blocks.length && blocks[index].type !== "chapter") {
          const child = blocks[index];
          if (child.type === "paragraph" || child.type === "subheading" || child.type === "quote") content.push(child.text);
          else if (child.type === "steps") content.push(...child.items.map((item) => `${item.number}、${item.text}`));
          else if (child.type === "list") content.push(...child.items.map((item) => `· ${item}`));
          else if (child.type === "table") content.push(...child.rows.map((row) => row.join("　")));
          index += 1;
        }
        htmlBlocks.push(special ? policyCard(block.text, content) : templateCard(block.text, content));
        continue;
      }
      htmlBlocks.push(chapter(block.text, block.number || ""));
      index += 1;
      continue;
    }

    if (block.type === "paragraph") {
      if (!seenChapter && isLead(block.text)) {
        htmlBlocks.push(`<p style="${P}color:${BLUE};font-style:italic;">${emphasized(block.text)}</p>`);
      } else if (seenChapter && anchors < 6 && isAnchor(block.text)) {
        anchors += 1;
        htmlBlocks.push(`<p style="${P}color:${BLUE};font-weight:700;">${emphasized(block.text)}</p>`);
      } else {
        htmlBlocks.push(paragraph(block.text));
      }
      paragraphs += 1;
    } else if (block.type === "subheading") htmlBlocks.push(subheading(block.text));
    else if (block.type === "steps") {
      const reference = block.items.every((item) => /《.+》/.test(item.text));
      const opinions = block.items.some((item) => item.text.length > 45) && block.items.every((item) => !/[：:]/.test(item.text));
      htmlBlocks.push(reference
        ? list(block.items.map((item) => `${item.number}、${item.text}`), true)
        : opinions ? numberedList(block.items) : steps(block.items));
    } else if (block.type === "list") htmlBlocks.push(list(block.items));
    else if (block.type === "quote") htmlBlocks.push(`<blockquote style="margin:0 0 24px;padding:14px 18px;background:${SOFT};border-left:3px solid ${BLUE};"><p style="margin:0;font-size:15px;line-height:1.85;color:#5A6B73;">${emphasized(block.text)}</p></blockquote>`);
    else if (block.type === "table") htmlBlocks.push(table(block.headers, block.rows));
    index += 1;
  }

  const safeTitle = titleOverride.trim() || title || "未命名文章";
  const header = `<section style="margin:0 0 32px;"><h1 style="margin:0 0 12px;font-size:24px;line-height:1.45;font-weight:700;color:#202020;letter-spacing:0.3px;">${inline(safeTitle)}</h1><p style="margin:0;font-size:14px;line-height:1.6;color:#9A9A9A;">小宣同志</p></section>`;
  const footer = `<section style="margin:42px 0 0;"><p style="margin:0 0 22px;font-size:18px;line-height:1.6;">💗 💙 💚</p><p style="margin:0 0 10px;font-size:17px;line-height:1.9;font-weight:700;color:#999;">感谢你读到这里。如果这篇文章对你有所帮助，欢迎分享给有需要的朋友。</p><p style="margin:0 0 24px;font-size:17px;line-height:1.9;font-weight:700;color:#999;">你的每一次关注和分享都是小宣更新的动力！😊</p><p style="margin:0 0 22px;font-size:16px;line-height:1.8;font-weight:700;font-style:italic;color:#D97941;">党务学习资料持续整理更新中～　—— 小宣同志</p><p style="margin:0;font-size:14px;line-height:1.8;color:#999;">小宣同志<br>持续分享基层党务知识与实务参考。</p></section>`;
  const body = htmlBlocks.join("");
  return {
    title: safeTitle,
    body,
    html: `${header}${body}${footer}`,
    headings: blocks.filter((block) => block.type === "chapter").length,
    tables: blocks.filter((block) => block.type === "table").length,
    paragraphs,
    characters: source.replace(/\s/g, "").length,
  };
}

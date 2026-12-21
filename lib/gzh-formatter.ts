export type GzhDocument = {
  title: string;
  body: string;
  html: string;
  headings: number;
  tables: number;
  paragraphs: number;
  characters: number;
};

const P = "margin:0 0 20px;font-size:16px;line-height:1.9;color:#262626;letter-spacing:0.2px;";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] || char);
}

function inline(value: string) {
  const tokens: string[] = [];
  const source = value.replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (_, bold: string, underline: string) => {
    const index = tokens.length;
    const text = bold || underline;
    tokens.push(`<span style="${bold ? "font-weight:700;" : "border-bottom:1px solid #6B6B6B;"}">${escapeHtml(text)}</span>`);
    return `\u0000${index}\u0000`;
  });
  return escapeHtml(source).replace(/\u0000(\d+)\u0000/g, (_, index: string) => tokens[Number(index)]);
}

function paragraph(value: string) {
  return `<p style="${P}">${inline(value)}</p>`;
}

function isTableDivider(line: string) {
  return /^\s*\|?\s*:?-{3,}/.test(line) && !/[^\s|:-]/.test(line);
}

function tableCells(line: string) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
}

function table(headers: string[], rows: string[][]) {
  const th = "padding:10px 8px;background:#EEF5F7;border:1px solid #D7E5EA;color:#4A86A0;font-weight:700;text-align:left;";
  const td = "padding:10px 8px;border:1px solid #E1E1E1;vertical-align:top;";
  return `<section style="margin:0 0 26px;overflow-x:auto;"><table style="width:100%;border-collapse:collapse;table-layout:fixed;font-size:13px;line-height:1.65;color:#262626;"><thead><tr>${headers.map((cell) => `<th style="${th}">${inline(cell)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${headers.map((_, index) => `<td style="${td}">${inline(row[index] || "")}</td>`).join("")}</tr>`).join("")}</tbody></table></section>`;
}

export function formatGzhArticle(source: string, titleOverride = ""): GzhDocument {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: string[] = [];
  let title = "";
  let bodyStart = 0;
  let headings = 0;
  let tables = 0;
  let paragraphs = 0;
  let chapter = 0;

  while (bodyStart < lines.length && !lines[bodyStart].trim()) bodyStart += 1;
  if (bodyStart < lines.length) {
    title = lines[bodyStart].trim().replace(/^#\s+/, "");
    bodyStart += 1;
  }

  for (let index = bodyStart; index < lines.length;) {
    const line = lines[index].trim();
    if (!line || /^(-{3,}|\*{3,})$/.test(line)) { index += 1; continue; }

    if (line.includes("|") && index + 1 < lines.length && isTableDivider(lines[index + 1])) {
      const headers = tableCells(line);
      const rows: string[][] = [];
      index += 2;
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) {
        rows.push(tableCells(lines[index]));
        index += 1;
      }
      blocks.push(table(headers, rows));
      tables += 1;
      continue;
    }

    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      const text = heading[2].trim();
      headings += 1;
      if (heading[1].length <= 2) {
        chapter += 1;
        blocks.push(`<section style="margin:0;"><p style="margin:34px 0 4px;text-align:center;font-size:20px;line-height:1.4;font-weight:800;color:#171717;">${chapter}</p><p style="margin:0 0 22px;text-align:center;font-size:18px;line-height:1.55;font-weight:800;color:#171717;">${inline(text)}</p></section>`);
      } else {
        blocks.push(`<p style="margin:26px 0 14px;padding-left:10px;border-left:3px solid #46B5B5;font-size:16px;font-weight:800;line-height:1.7;color:#262626;">${inline(text)}</p>`);
      }
      index += 1;
      continue;
    }

    const list = /^[-*+]\s+(.+)$/.exec(line);
    if (list) {
      const items: string[] = [];
      while (index < lines.length) {
        const item = /^[-*+]\s+(.+)$/.exec(lines[index].trim());
        if (!item) break;
        items.push(item[1]);
        index += 1;
      }
      blocks.push(`<section style="margin:0 0 24px;padding:14px 16px;background:#F5F9FA;border-left:3px solid #4A86A0;">${items.map((item, itemIndex) => `<p style="margin:${itemIndex === items.length - 1 ? "0" : "0 0 7px"};font-size:14px;line-height:1.8;color:#555555;">·　${inline(item)}</p>`).join("")}</section>`);
      continue;
    }

    if (/^>\s?/.test(line)) {
      blocks.push(`<p style="margin:0 0 24px;padding:4px 0 4px 16px;border-left:2px solid #4A86A0;font-size:15px;line-height:1.9;color:#555555;">${inline(line.replace(/^>\s?/, ""))}</p>`);
      index += 1;
      continue;
    }

    const numbered = /^(\d+)[.、]\s*(.+)$/.exec(line);
    if (numbered) {
      blocks.push(`<section style="margin:0 0 18px;"><p style="margin:0;font-size:15px;line-height:1.85;color:#555555;"><span style="color:#4A86A0;font-weight:800;">${numbered[1].padStart(2, "0")}　</span>${inline(numbered[2])}</p></section>`);
      index += 1;
      continue;
    }

    const textLines = [line.replace(/^#\s+/, "")];
    index += 1;
    while (index < lines.length && lines[index].trim()) {
      const next = lines[index].trim();
      if (/^(#{1,6})\s+|^[-*+]\s+|^>\s?|^\d+[.、]\s+/.test(next) || (next.includes("|") && index + 1 < lines.length && isTableDivider(lines[index + 1]))) break;
      textLines.push(next);
      index += 1;
    }
    blocks.push(paragraph(textLines.join("")));
    paragraphs += 1;
  }

  const safeTitle = titleOverride.trim() || title || "未命名文章";
  const header = `<section style="margin:0 0 28px;"><p style="margin:0 0 10px;font-size:22px;line-height:1.5;font-weight:800;color:#171717;">${inline(safeTitle)}</p><p style="margin:0;font-size:12px;color:#888888;">小宣同志 · 党务知识</p></section>`;
  const footer = `<section style="margin:28px 0 0;padding-top:16px;border-top:1px solid #E8E8E8;"><p style="margin:0 0 6px;font-size:16px;font-weight:800;color:#262626;">小宣同志</p><p style="margin:0;font-size:14px;line-height:1.8;color:#777777;">持续分享基层党务知识与实务参考。</p></section><p style="margin:24px 0 0;padding-top:10px;border-top:1px solid #F7E5D8;font-size:15px;line-height:1.8;color:#C55E1C;font-weight:700;">党务学习资料持续整理更新中～　—— 小宣同志</p>`;
  const body = blocks.join("");
  return {
    title: safeTitle,
    body,
    html: `<section style="max-width:100%;margin:0;padding:0;background:#FFFFFF;color:#262626;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',Arial,sans-serif;font-size:16px;line-height:1.9;letter-spacing:0.2px;">${header}${body}${footer}</section>`,
    headings,
    tables,
    paragraphs,
    characters: source.replace(/\s/g, "").length,
  };
}

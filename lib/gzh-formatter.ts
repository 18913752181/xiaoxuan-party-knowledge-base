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
  | { type: "table"; headers: string[]; rows: string[][] }
  | { type: "image"; url: string; alt: string };

export const GZH_THEMES = [
  { id: "classic", name: "经典蓝", primary: "#4A86A0", secondary: "#4FB3B3", soft: "#F4F8FA", border: "#D7E5EA" },
  { id: "fresh", name: "清新绿", primary: "#398575", secondary: "#55A58D", soft: "#F2F8F5", border: "#D4E7DE" },
  { id: "party-red", name: "党建红", primary: "#B44A45", secondary: "#C46A5E", soft: "#FBF5F3", border: "#EBD8D3" },
] as const;

export type GzhTheme = (typeof GZH_THEMES)[number]["id"];
export type GzhLayout = "xiaoxuan" | "xuanzhi" | "diary";
export const GZH_LAYOUTS = [
  { id: "xiaoxuan", name: "小宣", defaultTheme: "classic" },
  { id: "xuanzhi", name: "宣知", defaultTheme: "fresh" },
  { id: "diary", name: "小宣日记", defaultTheme: "fresh" },
] as const;

export function getGzhColors(layout: GzhLayout) {
  if (layout === "diary") return [
    { ...GZH_THEMES[0], primary: "#607F8C", secondary: "#C4DCE3", soft: "#F4F8F9", border: "#D9E6EA" },
    { ...GZH_THEMES[1], primary: "#6F8F72", secondary: "#B7D8BE", soft: "#F5F9F5", border: "#D8E7DA" },
    { ...GZH_THEMES[2], primary: "#A65F58", secondary: "#E5C4BE", soft: "#FBF6F4", border: "#EADDD9" },
  ];
  return layout === "xuanzhi" ? [
    { ...GZH_THEMES[0], primary: "#4885AF", secondary: "#A3C6DD", emphasis: "#35B3B6" },
    { ...GZH_THEMES[1], primary: "#26996C", secondary: "#A7D8C2", emphasis: "#43A891" },
    { ...GZH_THEMES[2], primary: "#B44A45", secondary: "#E1ABA7", emphasis: "#C46A5E" },
  ] : GZH_THEMES;
}

const P = "margin:0 0 20px;font-size:16px;line-height:1.9;color:#262626;letter-spacing:0.2px;";
const EMPHASIS_GREEN = "#43A891";
const AUTO_REQUIREMENT = /“[^“”\n]{2,24}”|第一责任人|主体责任|直接责任|(?:必须|应当|不得|严禁)[\u4e00-\u9fffA-Za-z0-9（）()、]{2,14}/g;
const AUTO_ACTION = /(?:及时|认真|严格|扎实|规范|妥善|主动|积极|切实|全面|持续|重点)?(?:做好|落实|推进|整理|移交|登记|接收|审核|开展|建立|完善|加强|执行|核验|抓好)[\u4e00-\u9fffA-Za-z0-9（）()、]{2,14}/g;
const AUTO_CONCLUSION = /(?:关键在于|核心是|本质是|重点是|最重要的是|不能仅仅|不能只是)[\u4e00-\u9fffA-Za-z0-9（）()、]{2,18}/g;
const AUTO_REFERENCE = /《[^《》\n]{2,40}》/g;
const AUTO_LEAD = /^[\u4e00-\u9fffA-Za-z0-9]{4,16}(?=[，：])/;
let BLUE: string = GZH_THEMES[0].primary;
let TEAL: string = GZH_THEMES[0].secondary;
let SOFT: string = GZH_THEMES[0].soft;
let BORDER: string = GZH_THEMES[0].border;

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] || char);
}

function inline(value: string, autoEmphasize = false) {
  const tokens: string[] = [];
  const addToken = (text: string, style: string, strong = false) => {
    const index = tokens.length;
    tokens.push(strong
      ? `<strong style="${style}">${escapeHtml(text)}</strong>`
      : `<span style="${style}">${escapeHtml(text)}</span>`);
    return `\u0000${index}\u0000`;
  };
  let source = value.replace(/\*\*([^*\n]+)\*\*|__([^_\n]+)__|==([^=\n]+)==|\+\+([^+\n]+)\+\+|<u>([^<>\n]+)<\/u>/gi, (_, bold: string, underline: string, highlight: string, dashed: string, htmlUnderline: string) => {
    const text = bold || underline || highlight || dashed || htmlUnderline;
    if (bold) return addToken(text, "font-weight:700;color:#202020;", true);
    const style = highlight
      ? `background:${SOFT};color:${BLUE};padding:1px 4px;border-radius:3px;font-weight:600;`
      : dashed
        ? `color:${EMPHASIS_GREEN};border-bottom:1px dashed ${EMPHASIS_GREEN};padding-bottom:2px;font-weight:700;`
        : `color:${BLUE};border-bottom:1px solid ${BLUE};padding-bottom:2px;font-weight:600;`;
    return addToken(text, style);
  });

  // 三层重点：行动要求画绿色虚线，核心判断加粗，制度名称加浅色底；每段最多两处。
  if (autoEmphasize && tokens.length === 0 && value.length >= 8) {
    let count = 0;
    const mark = (pattern: RegExp, style: string, strong = false) => {
      source = source.replace(pattern, (text) => {
        if (count >= 2) return text;
        count += 1;
        return addToken(text, style, strong);
      });
    };
    mark(AUTO_REQUIREMENT, `color:${EMPHASIS_GREEN};border-bottom:1px dashed ${EMPHASIS_GREEN};padding-bottom:2px;font-weight:700;`, true);
    mark(AUTO_CONCLUSION, `color:${BLUE};font-weight:700;`, true);
    mark(AUTO_REFERENCE, `background:${SOFT};color:${BLUE};padding:1px 4px;border-radius:3px;font-weight:600;`);
    mark(AUTO_ACTION, `color:${EMPHASIS_GREEN};border-bottom:1px dashed ${EMPHASIS_GREEN};padding-bottom:2px;font-weight:700;`, true);
    if (count === 0) mark(AUTO_LEAD, `color:${BLUE};font-weight:700;`, true);
  }
  return escapeHtml(source).replace(/\u0000(\d+)\u0000/g, (_, index: string) => tokens[Number(index)]);
}

function emphasized(value: string) {
  return inline(value, true);
}

function paragraph(value: string) {
  const note = /^(重点|核心结论|注意|提示|小宣提醒|落实要点)[：:]\s*([\s\S]+)$/.exec(value);
  if (note) {
    const warning = note[1] === "注意";
    const background = warning ? "#FFF9E9" : note[1] === "落实要点" ? "#F0FAF7" : SOFT;
    const accent = warning ? "#B98500" : BLUE;
    return `<section style="margin:0 0 24px;padding:13px 16px;background:${background};border-left:3px solid ${accent};border-radius:0 5px 5px 0;"><p style="margin:0 0 5px;font-size:13px;font-weight:800;color:${accent};">${note[1]}</p><p style="margin:0;font-size:15px;line-height:1.85;color:#4A4A4A;">${emphasized(note[2])}</p></section>`;
  }
  return `<p style="${P}">${emphasized(value)}</p>`;
}

function chapter(text: string, number: string) {
  return `<section style="margin:38px 0 24px;text-align:center;"><p style="margin:0 0 10px;font-size:22px;line-height:1.3;font-weight:700;color:#222;">${escapeHtml(number)}</p><p style="margin:0;font-size:19px;line-height:1.55;font-weight:700;color:#222;">${inline(text)}</p></section>`;
}

function subheading(text: string) {
  return `<p style="margin:28px 0 16px;padding-left:10px;border-left:3px solid ${TEAL};font-size:17px;line-height:1.7;font-weight:700;color:${BLUE};">${emphasized(text)}</p>`;
}

function steps(items: { number: string; text: string }[]) {
  return `<section style="margin:6px 0 26px;">${items.map(({ number, text }) => {
    const split = /^(.{2,24}?)[：:]\s*(.+)$/.exec(text);
    const title = split ? split[1] : text;
    const description = split ? split[2] : "";
    return `<section style="display:flex;align-items:flex-start;margin:0 0 20px;"><span style="flex:0 0 34px;margin-right:12px;font-size:25px;line-height:1.35;font-weight:700;color:${TEAL};">${escapeHtml(number.padStart(2, "0"))}</span><section style="flex:1;min-width:0;"><p style="margin:0;font-size:16px;line-height:1.8;font-weight:700;color:${BLUE};">${emphasized(title)}</p>${description ? `<p style="margin:4px 0 0;font-size:15px;line-height:1.85;color:#777;">${emphasized(description)}</p>` : ""}</section></section>`;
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

function imageMarkup(url: string, alt: string) {
  return `<p style="margin:0 0 24px;text-align:center;"><img src="${escapeHtml(url)}" alt="${escapeHtml(alt)}" style="max-width:100%;height:auto;display:inline-block;vertical-align:middle;"/></p>`;
}

function zhiLeaf(value: string, style = "") {
  return `<span leaf=""${style ? ` style="${style}"` : ""}>${escapeHtml(value)}</span>`;
}

function zhiInline(value: string, emphasisColor: string) {
  const pattern = /\*\*([^*]+)\*\*|__([^_]+)__|<u>([^<]+)<\/u>|\+\+([^+]+)\+\+|==([^=]+)==|\*([^*]+)\*/g;
  let result = "", offset = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(value))) {
    if (match.index > offset) result += zhiLeaf(value.slice(offset, match.index));
    const style = match[1] ? "font-weight:700;color:#444444;" : match[5] ? `font-weight:700;color:${emphasisColor};` : match[6] ? "font-style:italic;" : "border-bottom:1px dashed #A7D8C2;padding-bottom:2px;";
    result += zhiLeaf(match.slice(1).find(Boolean) || "", style);
    offset = pattern.lastIndex;
  }
  if (offset < value.length) result += zhiLeaf(value.slice(offset));
  return result;
}

type ZhiEmphasis = { start: number; end: number; kind: "bold" | "keyword" | "conclusion" };

function zhiEmphases(text: string, allowConclusion: boolean): ZhiEmphasis[] {
  if (/\*\*|__|<u>|\+\+|==|\*[^*]+\*/.test(text)) return [];
  const marks: ZhiEmphasis[] = [];
  const add = (start: number, end: number, kind: ZhiEmphasis["kind"]) => {
    if (end > start && !marks.some((mark) => start < mark.end && end > mark.start)) marks.push({ start, end, kind });
  };
  const keyword = /(?:商品名|品牌名|简称)([A-Za-z0-9\u3400-\u9fff-]{2,14})(?=[，。；、：:！？\s])|(?:带来的|主要的|值得关注的)(场景变化|核心变化|关键变化|核心差异|关键环节|核心问题|核心机制)/.exec(text);
  if (keyword) {
    const word = keyword[1] || keyword[2];
    const start = keyword.index + keyword[0].lastIndexOf(word);
    add(start, start + word.length, "keyword");
  }
  const caveat = /(?:仍需|尚需|仍有待|尚待|还需|有待)[^。！？；]{2,38}(?:验证|核实|确认|观察|检验|评估|证实)/.exec(text);
  if (caveat) add(caveat.index, caveat.index + caveat[0].length, "bold");

  // Keep qualifications and units with comparison figures, without promoting dates.
  const metrics = /(?:降至|升至|增长|下降|减少|提高|提升|降低|达到|不超过|超过|约为|约|不足|至少)?\s*\d+(?:\.\d+)?\s*(?:[%％]|万亿元|亿元|万元|万人次|万人|人次|倍|公里|个百分点|例|家|元)(?:以内|以上|以下|左右)?/g;
  let metric: RegExpExecArray | null;
  let metricCount = 0;
  while (metricCount < 2 && (metric = metrics.exec(text))) {
    const before = text.slice(0, metric.index);
    const boundary = Math.max(before.lastIndexOf("，"), before.lastIndexOf("。"), before.lastIndexOf("；"), before.lastIndexOf("："));
    const qualifier = /(?:预计|预期|预测|估计|计划|有望|可能)/.exec(before.slice(boundary + 1));
    const start = qualifier && metric.index - (boundary + 1 + qualifier.index) <= 52
      ? boundary + 1 + qualifier.index : metric.index;
    add(start, metric.index + metric[0].length, "bold");
    metricCount += 1;
  }
  if (!marks.length) {
    const transition = /(?:首次|首个|首例|^其中(?=[，、])|(?<=。)其中(?=[，、]))/.exec(text);
    if (transition) add(transition.index, transition.index + transition[0].length, "bold");
  }

  if (!marks.length && allowConclusion) {
    const conclusion = /(?:关键在于|核心(?:是|在于)|重点是|本质上是|最重要的是|真正决定|不能仅仅|不能只是|并不直接等于|并不意味着|更为关键|更加关键|重要的竞争能力|换句话说|也就是说)/;
    const directJudgment = /(?:不只是.{1,24}还(?:有|包括|要)|不仅.{1,24}还|不是.{1,24}而是|两回事|更值得关注)/;
    if (text.length <= 90 && (isAnchor(text) || conclusion.test(text) || directJudgment.test(text))) {
      const colon = text.indexOf("：");
      const start = colon >= 0 && colon < text.length - 8 && conclusion.test(text.slice(0, colon)) ? colon + 1 : 0;
      const end = /[。！？]$/.test(text) ? text.length - 1 : text.length;
      add(start, end, conclusion.test(text) ? "conclusion" : "bold");
    }
  }
  return marks.sort((a, b) => a.start - b.start);
}

function zhiAutoInline(text: string, emphasisColor: string, marks: ZhiEmphasis[]) {
  if (!marks.length) return zhiInline(text, emphasisColor);
  let output = "", offset = 0;
  for (const mark of marks) {
    if (mark.start > offset) output += zhiLeaf(text.slice(offset, mark.start));
    const style = mark.kind === "keyword" ? `font-weight:700;color:${emphasisColor};`
      : mark.kind === "conclusion" ? "font-weight:700;color:#444444;border-bottom:1px dashed #A7D8C2;padding-bottom:2px;"
      : "font-weight:700;color:#444444;";
    output += zhiLeaf(text.slice(mark.start, mark.end), style);
    offset = mark.end;
  }
  if (offset < text.length) output += zhiLeaf(text.slice(offset));
  return output;
}
function renderXuanzhi(blocks: Block[], palette: { primary: string; secondary: string; soft: string; border: string; emphasis?: string }) {
  const emphasisColor = palette.emphasis || palette.primary;
  const bodyStyle = "margin:0 0 22px;font-size:16px;line-height:2.05;letter-spacing:0.6px;color:#444444;text-align:justify;";
  const paragraph = (text: string, style = "") => `<p style="${bodyStyle}${style}">${zhiInline(text, emphasisColor)}</p>`;
  const chapter = (number: string, text: string) => `<section style="margin:36px 0 30px;text-align:center;"><p style="margin:0;text-align:center;line-height:1.6;"><span style="display:inline-block;padding:0px 3px;border-top:1px solid #A4A4A4;border-left:1px solid #A4A4A4;border-right:4px solid ${palette.primary};border-bottom:4px solid ${palette.primary};background:#FFFFFF;color:#595959;font-size:14px;line-height:1.5;">${zhiLeaf(number.padStart(2, "0"))}</span></p>${text ? `<p style="margin:14px 0 0;font-size:16px;line-height:1.75;font-weight:600;color:#505050;text-align:center;">${zhiInline(text, emphasisColor)}</p>` : ""}</section>`;
  const output: string[] = [];
  let number = 0, lastConclusion = false, seenBody = false;
  const hasChapters = blocks.some((block) => block.type === "chapter");
  for (const block of blocks) {
    if (!hasChapters && number === 0 && block.type !== "image") {
      output.push(chapter("1", ""));
      number = 1;
    }
    if (block.type === "chapter") {
      const inputNumber = Number(block.number);
      number = Number.isFinite(inputNumber) && inputNumber > 0 ? inputNumber : number + 1;
      output.push(chapter(String(number), block.text));
      lastConclusion = false;
    } else if (block.type === "paragraph") {
      const disclaimer = /^(?:仅供|本文仅供|声明[：:]|免责声明[：:]|本文不构成)/.test(block.text) && block.text.length <= 150;
      const lead = !seenBody && number <= 1 && block.text.length <= 170 && !disclaimer && !/\*\*|__|<u>|\+\+|==/.test(block.text);
      seenBody = true;
      if (disclaimer) {
        output.push(paragraph(block.text, "font-size:14px;color:#999999;"));
        lastConclusion = false;
      } else if (lead) {
        output.push(paragraph(block.text, `color:${emphasisColor};font-style:italic;`));
        lastConclusion = false;
      } else {
        const marks = zhiEmphases(block.text, !lastConclusion);
        output.push(`<p style="${bodyStyle}">${zhiAutoInline(block.text, emphasisColor, marks)}</p>`);
        lastConclusion = marks.some((mark) => mark.kind === "conclusion");
      }
    } else if (block.type === "subheading") {
      output.push(`<p style="${bodyStyle}margin-top:6px;font-weight:700;color:#444444;text-align:left;">${zhiInline(block.text, emphasisColor)}</p>`);
      seenBody = true;
      lastConclusion = false;
    } else if (block.type === "steps") {
      output.push(...block.items.map((item) => paragraph(item.number + "、" + item.text)));
    } else if (block.type === "list") {
      output.push(...block.items.map((item) => paragraph("· " + item, "color:#999999;")));
    } else if (block.type === "quote") {
      output.push(paragraph(block.text, "font-style:italic;"));
    } else if (block.type === "image") {
      output.push(imageMarkup(block.url, block.alt));
    } else if (block.type === "table") {
      const th = `padding:8px 6px;border:1px solid ${palette.border};background:${palette.soft};font-weight:600;text-align:left;`;
      const td = "padding:8px 6px;border:1px solid #E5E5E5;vertical-align:top;";
      output.push(`<section style="margin:0 0 22px;"><table style="width:100%;border-collapse:collapse;table-layout:fixed;font-size:14px;line-height:1.8;color:#505050;"><thead><tr>${block.headers.map((cell) => `<th style="${th}">${zhiInline(cell, emphasisColor)}</th>`).join("")}</tr></thead><tbody>${block.rows.map((row) => `<tr>${block.headers.map((_, i) => `<td style="${td}">${zhiInline(row[i] || "", emphasisColor)}</td>`).join("")}</tr>`).join("")}</tbody></table></section>`);
    }
  }
  return output.join("");
}

function diaryInline(value: string, palette: { primary: string; secondary: string }) {
  const pattern = /\*\*([^*]+)\*\*|__([^_]+)__|<u>([^<]+)<\/u>|\+\+([^+]+)\+\+|==([^=]+)==|\*([^*]+)\*/g;
  let result = "", offset = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(value))) {
    if (match.index > offset) result += escapeHtml(value.slice(offset, match.index));
    const text = match.slice(1).find(Boolean) || "";
    const style = match[1] ? "font-weight:700;color:#252525;"
      : match[5] ? `color:${palette.primary};border-bottom:2px solid ${palette.secondary};padding-bottom:2px;font-weight:600;`
      : match[6] ? `color:${palette.primary};`
      : match[4] ? `color:${palette.primary};border-bottom:1px dashed ${palette.primary};padding-bottom:2px;`
      : `color:${palette.primary};border-bottom:1px solid ${palette.primary};padding-bottom:2px;`;
    result += `<span style="${style}">${escapeHtml(text)}</span>`;
    offset = pattern.lastIndex;
  }
  if (offset < value.length) result += escapeHtml(value.slice(offset));
  return result;
}

function renderDiary(blocks: Block[], palette: { primary: string; secondary: string; soft: string; border: string }, title: string) {
  const bodyStyle = "margin:0 0 22px;font-size:16px;line-height:2;letter-spacing:0.5px;color:#3F3F3F;text-align:justify;";
  const paragraph = (text: string, style = "") => `<p style="${bodyStyle}${style}">${diaryInline(text, palette)}</p>`;
  const output: string[] = [];
  for (const block of blocks) {
    if (block.type === "chapter") {
      output.push(`<section style="display:flex;align-items:center;gap:10px;margin:34px 0 20px;"><span style="display:block;flex:0 0 13px;width:13px;height:13px;border:3px solid #A9A9B2;border-radius:50%;background:#D8D8DE;box-sizing:border-box;"></span><p style="margin:0;font-size:18px;line-height:1.65;font-weight:700;color:#2F2F2F;">${diaryInline(block.text, palette)}</p></section>`);
    } else if (block.type === "subheading") {
      output.push(`<section style="display:flex;align-items:flex-start;gap:10px;margin:28px 0 16px;"><span style="display:block;flex:0 0 8px;width:8px;height:8px;margin-top:10px;background:${palette.primary};transform:rotate(45deg);"></span><p style="margin:0;font-size:17px;line-height:1.75;font-weight:700;color:#3A3A3A;">${diaryInline(block.text, palette)}</p></section>`);
    } else if (block.type === "paragraph") {
      const note = /^(小宣提醒|注意|提示)[：:]\s*([\s\S]+)$/.exec(block.text);
      if (note) {
        output.push(`<section style="margin:0 0 24px;padding:14px 16px;background:${palette.soft};border-left:2px solid ${palette.primary};"><p style="margin:0 0 5px;font-size:13px;font-weight:700;color:${palette.primary};">${note[1]}</p><p style="margin:0;font-size:15px;line-height:1.9;color:#555555;">${diaryInline(note[2], palette)}</p></section>`);
      } else output.push(paragraph(block.text));
    } else if (block.type === "steps") {
      output.push(`<section style="margin:0 0 24px;">${block.items.map((item) => `<section style="display:flex;align-items:flex-start;margin:0 0 13px;"><span style="flex:0 0 30px;margin-right:8px;font-size:16px;line-height:2;font-weight:700;color:${palette.primary};">${escapeHtml(item.number)}.</span><p style="margin:0;flex:1;min-width:0;font-size:16px;line-height:2;color:#3F3F3F;letter-spacing:0.5px;">${diaryInline(item.text, palette)}</p></section>`).join("")}</section>`);
    } else if (block.type === "list") {
      output.push(`<section style="margin:0 0 24px;">${block.items.map((item) => `<section style="display:flex;align-items:flex-start;margin:0 0 10px;"><span style="flex:0 0 7px;width:7px;height:7px;margin:13px 12px 0 3px;border-radius:50%;background:${palette.primary};"></span><p style="margin:0;flex:1;min-width:0;font-size:16px;line-height:2;color:#3F3F3F;letter-spacing:0.5px;">${diaryInline(item, palette)}</p></section>`).join("")}</section>`);
    } else if (block.type === "quote") {
      output.push(`<section style="margin:28px 0;padding:12px 0;border-top:1px solid ${palette.secondary};border-bottom:1px solid ${palette.secondary};"><p style="margin:0;font-size:16px;line-height:2;color:#555555;letter-spacing:0.5px;">${diaryInline(block.text, palette)}</p></section>`);
    } else if (block.type === "table") {
      const th = `padding:9px 7px;border-bottom:2px solid ${palette.secondary};background:${palette.soft};color:#444444;font-weight:700;text-align:left;`;
      const td = "padding:9px 7px;border-bottom:1px solid #E8E8E8;vertical-align:top;color:#555555;";
      output.push(`<section style="margin:0 0 24px;overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:14px;line-height:1.8;"><thead><tr>${block.headers.map((cell) => `<th style="${th}">${diaryInline(cell, palette)}</th>`).join("")}</tr></thead><tbody>${block.rows.map((row) => `<tr>${block.headers.map((_, index) => `<td style="${td}">${diaryInline(row[index] || "", palette)}</td>`).join("")}</tr>`).join("")}</tbody></table></section>`);
    } else if (block.type === "image") output.push(imageMarkup(block.url, block.alt));
  }
  const header = `<header style="margin:0 0 34px;"><h1 style="margin:0 0 12px;font-size:25px;line-height:1.5;font-weight:800;color:#202020;letter-spacing:0.3px;">${escapeHtml(title)}</h1><p style="margin:0;font-size:13px;line-height:1.7;color:#999999;letter-spacing:1px;">小宣日记 · 记录日常</p></header>`;
  const footer = `<footer style="margin:46px 0 0;text-align:center;"><p style="margin:0 0 30px;font-size:19px;line-height:1.6;font-weight:700;letter-spacing:2px;color:${palette.primary};">- END -</p><p style="margin:0 0 8px;font-size:16px;line-height:1.9;color:#555555;">感谢阅读，我们下一篇见</p><p style="margin:0;font-size:13px;line-height:1.8;color:#999999;">记录工作，也记录生活。—— 小宣同志</p></footer>`;
  return { body: output.join(""), html: `<section style="margin:0;padding:0;background:#FFFFFF;">${header}${output.join("")}${footer}</section>` };
}

function isTableDivider(line: string) {
  return /^\s*\|?\s*:?-{3,}/.test(line) && !/[^\s|:-]/.test(line);
}

function tableCells(line: string) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
}

function chapterMatch(line: string) {
  const normalized = line.trim()
    .replace(/^\*\*(.+)\*\*$/, "$1")
    .replace(/^\*\*([0-9０-９]{1,2})\*\*/, "$1");
  const arabic = /^([0-9０-９]{1,2})(?:\s*[|｜│丨┃￨]\s*|\s+)(\S.*)$/.exec(normalized);
  if (arabic) {
    const digits = arabic[1].replace(/[０-９]/g, (digit) => String(digit.charCodeAt(0) - 0xFF10));
    const explicitChapter = /[|｜│丨┃￨]/.test(arabic[0]) || /^0\d$/.test(digits);
    if (explicitChapter) return { number: String(Number(digits)), text: arabic[2].trim() };
  }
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

export function formatGzhArticle(source: string, titleOverride = "", theme: GzhTheme = "classic", layout: GzhLayout = "xiaoxuan"): GzhDocument {
  const colors = getGzhColors(layout);
  const palette = colors.find((item) => item.id === theme) || colors[0];
  BLUE = palette.primary;
  TEAL = palette.secondary;
  SOFT = palette.soft;
  BORDER = palette.border;
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let title = "";
  let bodyStart = 0;
  let inTemplate = false;
  let lastNumericChapter = 0;
  let nestedNumericNext = 0;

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

    const image = /^!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$/.exec(line);
    if (image) {
      blocks.push({ type: "image", alt: image[1], url: image[2] });
      index += 1;
      continue;
    }
    const standaloneNumber = /^(\d{1,2})$/.exec(line);
    if (standaloneNumber) {
      blocks.push({ type: "chapter", text: "", number: String(Number(standaloneNumber[1])) });
      inTemplate = false;
      nestedNumericNext = 0;
      index += 1;
      continue;
    }

    const markdownHeading = /^(#{1,6})\s+(.+)$/.exec(line);
    const plainChapter = chapterMatch(markdownHeading?.[2] || line);
    const numericChapter = Number(plainChapter?.number);
    const hasNumericChapter = Boolean(plainChapter?.number && Number.isFinite(numericChapter) && numericChapter > 0);
    // 数字回落到 01 后开始嵌套分点；后续 02、03 即使夹着正文也仍属于这一组。
    const continuesNestedNumericList = Boolean(!markdownHeading && hasNumericChapter && nestedNumericNext > 0 && numericChapter === nestedNumericNext);
    const resetsChapter = Boolean(!markdownHeading && hasNumericChapter && (continuesNestedNumericList || numericChapter <= lastNumericChapter));
    if ((markdownHeading || plainChapter || isSpecialHeading(line)) && !resetsChapter) {
      const level = markdownHeading?.[1].length || 2;
      const text = plainChapter?.text || markdownHeading?.[2].trim() || line.replace(/[:：]$/, "");
      const number = plainChapter?.number || String(blocks.filter((block) => block.type === "chapter").length + 1);
      if (hasNumericChapter) lastNumericChapter = numericChapter;
      nestedNumericNext = 0;
      blocks.push(level >= 3 && !isSpecialHeading(line)
        ? { type: "subheading", text }
        : { type: "chapter", text, number });
      inTemplate = !/(政策依据|制度依据|参考依据|主要依据)/.test(text) && /(附件|材料清单|模板)/.test(text);
      index += 1;
      continue;
    }

    const bullet = /^(?:[-*+]|[·•])\s+(.+)$/.exec(line);
    if (bullet) {
      const items: string[] = [];
      while (index < lines.length) {
        const item = /^(?:[-*+]|[·•])\s+(.+)$/.exec(lines[index].trim());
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

    if (/^(?:\d+[.、]|\d{1,2}\s+)\s*.+/.test(line) || /^第[一二三四五六七八九十]+步[：:]/.test(line)) {
      const items: { number: string; text: string }[] = [];
      const chineseNumbers: Record<string, string> = { 一: "1", 二: "2", 三: "3", 四: "4", 五: "5", 六: "6", 七: "7", 八: "8", 九: "9", 十: "10" };
      while (index < lines.length) {
        const current = lines[index].trim();
        const item = /^(\d+)[.、]\s*(.+)$/.exec(current) || /^(\d{1,2})\s+(.+)$/.exec(current);
        const operation = /^第([一二三四五六七八九十]+)步[：:]\s*(.+)$/.exec(current);
        if (item) items.push({ number: item[1], text: item[2] });
        else if (operation) {
          const description = lines[index + 1]?.trim() || "";
          items.push({ number: chineseNumbers[operation[1]] || "", text: `${operation[2]}：${description}` });
          index += 1;
        } else break;
        index += 1;
      }
      const lastItemNumber = Number(items[items.length - 1]?.number);
      if (lastNumericChapter > 0 && Number.isInteger(lastItemNumber) && lastItemNumber > 0) {
        nestedNumericNext = lastItemNumber + 1;
      }
      blocks.push({ type: "steps", items });
      continue;
    }

    const ordinalSubheading = /^第[一二三四五六七八九十百\d]+[，、：:]\s*(?:是\s*)?[^。！？；]{1,40}[。！？]?$/.test(line);
    if (ordinalSubheading || /^（[一二三四五六七八九十]+）/.test(line) || (line.endsWith("？") && line.length <= 40)) {
      blocks.push({ type: "subheading", text: line });
      index += 1;
      continue;
    }

    blocks.push({ type: "paragraph", text: line.replace(/^#\s+/, "") });
    index += 1;
  }

  if (layout === "diary") {
    const safeTitle = titleOverride.trim() || title || "未命名文章";
    const diary = renderDiary(blocks, palette, safeTitle);
    return {
      title: safeTitle,
      body: diary.body,
      html: diary.html,
      headings: blocks.filter((block) => block.type === "chapter").length,
      tables: blocks.filter((block) => block.type === "table").length,
      paragraphs: blocks.filter((block) => block.type === "paragraph").length,
      characters: source.replace(/\s/g, "").length,
    };
  }

  if (layout === "xuanzhi") {
    const body = renderXuanzhi(blocks, palette);
    return {
      title: titleOverride.trim() || title || "未命名文章",
      body,
      html: `<section style="margin:0;padding:0;background:#FFFFFF;">${body}</section>`,
      headings: blocks.filter((block) => block.type === "chapter").length,
      tables: blocks.filter((block) => block.type === "table").length,
      paragraphs: blocks.filter((block) => block.type === "paragraph").length,
      characters: source.replace(/\s/g, "").length,
    };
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
    else if (block.type === "image") htmlBlocks.push(imageMarkup(block.url, block.alt));
    index += 1;
  }

  const safeTitle = titleOverride.trim() || title || "未命名文章";
  const header = `<section style="margin:0 0 32px;padding:20px 0 0;border-top:3px solid ${TEAL};border-bottom:1px solid #E8E8E8;"><p style="margin:0 0 10px;font-size:12px;line-height:1.6;color:#888888;letter-spacing:2px;">党务知识 · 专题学习</p><h1 style="margin:0 0 12px;font-size:24px;line-height:1.45;font-weight:700;color:#202020;letter-spacing:0.3px;">${inline(safeTitle)}</h1><p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#888888;">小宣同志</p></section>`;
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

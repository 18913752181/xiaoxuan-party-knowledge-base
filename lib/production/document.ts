import JSZip from "jszip";

type ParagraphKind = "title" | "heading1" | "heading2" | "body";

function xmlText(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function runProperties(kind: ParagraphKind) {
  const font = kind === "title" ? "方正小标宋简体" : kind === "heading1" ? "黑体" : kind === "heading2" ? "楷体" : "仿宋";
  const size = kind === "title" ? "44" : "32";
  return `<w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="${font}" w:cs="${font}" w:hint="eastAsia"/><w:b w:val="0"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:lang w:val="zh-CN" w:eastAsia="zh-CN"/></w:rPr>`;
}

function paragraphProperties(kind: ParagraphKind) {
  if (kind === "title") return '<w:pPr><w:pStyle w:val="Title"/><w:spacing w:before="0" w:after="360" w:line="560" w:lineRule="exact"/><w:ind w:firstLine="0"/><w:jc w:val="center"/></w:pPr>';
  if (kind === "heading1") return '<w:pPr><w:pStyle w:val="Heading1"/><w:spacing w:before="120" w:after="40" w:line="560" w:lineRule="exact"/><w:ind w:firstLine="0"/><w:jc w:val="both"/></w:pPr>';
  if (kind === "heading2") return '<w:pPr><w:pStyle w:val="Heading2"/><w:spacing w:before="0" w:after="0" w:line="560" w:lineRule="exact"/><w:ind w:firstLine="0"/><w:jc w:val="both"/></w:pPr>';
  return '<w:pPr><w:spacing w:before="0" w:after="0" w:line="560" w:lineRule="exact"/><w:ind w:firstLine="420"/><w:jc w:val="both"/></w:pPr>';
}

function paragraph(text: string, kind: ParagraphKind) {
  return `<w:p>${paragraphProperties(kind)}<w:r>${runProperties(kind)}<w:t xml:space="preserve">${xmlText(text)}</w:t></w:r></w:p>`;
}

function paragraphKind(line: string): ParagraphKind {
  if (/^[一二三四五六七八九十百千万]+、/.test(line)) return "heading1";
  if (/^[（(][一二三四五六七八九十百千万]+[）)]/.test(line)) return "heading2";
  return "body";
}

function style(styleId: string, name: string, kind: ParagraphKind, defaultStyle = false) {
  return `<w:style w:type="paragraph"${defaultStyle ? ' w:default="1"' : ""} w:styleId="${styleId}"><w:name w:val="${name}"/>${defaultStyle ? "" : '<w:basedOn w:val="Normal"/>'}${kind === "body" ? "" : '<w:next w:val="Normal"/><w:qFormat/>'}${paragraphProperties(kind).replace(`<w:pStyle w:val="${styleId}"/>`, "")}${runProperties(kind)}</w:style>`;
}

/** Create a real DOCX package without sending the administrator's text to another service. */
export async function createProductionDocument(title: string, content: string) {
  const zip = new JSZip();
  const lines = content.replace(/\r\n?/g, "\n").split("\n").map((line) => line.trim()).filter(Boolean);
  const body = lines.map((line) => paragraph(line, paragraphKind(line))).join("");
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`);
  zip.folder("_rels")!.file(".rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
  zip.folder("word")!.file("document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraph(title, "title")}${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  zip.folder("word")!.file("styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault>${runProperties("body")}</w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="0" w:line="560" w:lineRule="exact"/><w:jc w:val="both"/></w:pPr></w:pPrDefault></w:docDefaults>${style("Normal", "Normal", "body", true)}${style("Title", "Title", "title")}${style("Heading1", "heading 1", "heading1")}${style("Heading2", "heading 2", "heading2")}</w:styles>`);
  zip.folder("word")!.folder("_rels")!.file("document.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  zip.folder("docProps")!.file("core.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xmlText(title)}</dc:title><dc:creator>宣知</dc:creator></cp:coreProperties>`);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

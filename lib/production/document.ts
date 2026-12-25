import JSZip from "jszip";

type ParagraphKind = "title" | "heading1" | "heading2" | "heading3" | "body";

function xmlText(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// These are the original format-converter settings, not a new document design.
function runProperties(kind: ParagraphKind) {
  const font = kind === "title" ? "方正小标宋" : kind === "heading1" ? "黑体" : kind === "heading2" ? "楷体_GB2312" : "仿宋_GB2312";
  const size = kind === "title" ? "44" : "30";
  const bold = kind === "body" ? "" : "<w:b/>";
  return `<w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="${font}"/>${bold}<w:sz w:val="${size}"/></w:rPr>`;
}

function paragraphProperties(kind: ParagraphKind) {
  if (kind === "title") return '<w:pPr><w:spacing w:lineRule="exact" w:line="560" w:before="240" w:after="240"/><w:jc w:val="center"/></w:pPr>';
  if (kind === "body") return '<w:pPr><w:spacing w:lineRule="exact" w:line="560" w:before="0" w:after="0"/><w:ind w:firstLine="600"/><w:jc w:val="both"/></w:pPr>';
  return '<w:pPr><w:spacing w:lineRule="exact" w:line="560" w:before="120" w:after="120"/><w:jc w:val="left"/></w:pPr>';
}

function paragraph(text: string, kind: ParagraphKind) {
  const value = xmlText(text);
  return `<w:p>${paragraphProperties(kind)}<w:r>${runProperties(kind)}${text === " " ? `<w:t xml:space="preserve">${value}</w:t>` : `<w:t>${value}</w:t>`}</w:r></w:p>`;
}

function paragraphKind(line: string): ParagraphKind {
  if (/^[一二三四五六七八九十]+、/.test(line)) return "heading1";
  if (/^（[一二三四五六七八九十]+）/.test(line)) return "heading2";
  if (/^\d+[\.、]/.test(line) || /^一?[是有的]?[一二三四五六七八九十]+[，、]/.test(line.slice(0, 10))) return "heading3";
  return "body";
}

function headerFooterRun(text: string) {
  return `<w:r><w:rPr><w:rFonts w:ascii="仿宋_GB2312" w:hAnsi="仿宋_GB2312" w:eastAsia="仿宋_GB2312"/><w:color w:val="808080"/><w:sz w:val="18"/></w:rPr><w:t>${xmlText(text)}</w:t></w:r>`;
}

/** Create the same DOCX layout as the original format converter, without external uploads. */
export async function createProductionDocument(title: string, content: string) {
  const zip = new JSZip();
  const lines = content.replace(/\r\n?/g, "\n").split("\n").map((line) => line.trim());
  const body = lines.map((line) => paragraph(line || " ", line ? paragraphKind(line) : "body")).join("");
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`);
  zip.folder("_rels")!.file(".rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
  zip.folder("word")!.file("document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${paragraph(title, "title")}${body}<w:sectPr><w:headerReference w:type="default" r:id="rId2"/><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1797" w:bottom="1440" w:left="1797" w:header="720" w:footer="720" w:gutter="0"/><w:cols w:space="720"/><w:docGrid w:linePitch="360"/></w:sectPr></w:body></w:document>`);
  zip.folder("word")!.file("styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="宋体"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="paragraph" w:styleId="Header"><w:name w:val="header"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="99"/><w:unhideWhenUsed/></w:style><w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="99"/><w:unhideWhenUsed/></w:style></w:styles>`);
  zip.folder("word")!.file("header1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:pStyle w:val="Header"/><w:jc w:val="right"/></w:pPr>${headerFooterRun("小宣资料库")}</w:p></w:hdr>`);
  zip.folder("word")!.file("footer1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:pStyle w:val="Footer"/><w:jc w:val="center"/></w:pPr>${headerFooterRun("https://xiaoxuanvip.com/")}</w:p></w:ftr>`);
  zip.folder("word")!.folder("_rels")!.file("document.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>`);
  zip.folder("docProps")!.file("core.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xmlText(title)}</dc:title><dc:creator>宣知</dc:creator></cp:coreProperties>`);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const JSZip = require("jszip");

function load(file, mocks = {}) {
  const module = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }
  }).outputText;
  new Function("require", "module", "exports", source)((id) => mocks[id] || require(id), module, module.exports);
  return module.exports;
}

async function main() {
  const input = new JSZip();
  input.file("xl/worksheets/sheet1.xml", `<?xml version="1.0"?><worksheet><sheetPr codeName="SheetOne"/><dimension ref="A1:H40"/><sheetData><row r="1"><c><v>第一行完整内容</v></c></row></sheetData><pageMargins left="0.7" right="0.7"/><pageSetup scale="65" fitToWidth="3" custom="keep"/></worksheet>`);
  input.file("xl/worksheets/sheet2.xml", `<?xml version="1.0"?><worksheet><sheetData><row r="1"><c><v>第二个工作表</v></c></row></sheetData><drawing r:id="rId1"/></worksheet>`);
  input.file("xl/worksheets/sheet3.xml", `<?xml version="1.0"?><worksheet><sheetPr><tabColor rgb="FFFF0000"/><pageSetUpPr fitToPage="0" filterMode="1"/></sheetPr><sheetData/><pageMargins/><pageSetup orientation="portrait" fitToHeight="2"/></worksheet>`);
  input.file("xl/workbook.xml", "<workbook><sheets><sheet name=\"一\"/><sheet name=\"二\"/><sheet name=\"三\"/></sheets></workbook>");

  const { fitSpreadsheetToPageWidth } = load("lib/material-document-preview.ts");
  const outputBuffer = await fitSpreadsheetToPageWidth(await input.generateAsync({ type: "nodebuffer" }));
  const output = await JSZip.loadAsync(outputBuffer);
  const sheet1 = await output.file("xl/worksheets/sheet1.xml").async("string");
  const sheet2 = await output.file("xl/worksheets/sheet2.xml").async("string");
  const sheet3 = await output.file("xl/worksheets/sheet3.xml").async("string");

  for (const sheet of [sheet1, sheet2, sheet3]) {
    assert.match(sheet, /fitToPage="1"/);
    assert.match(sheet, /fitToWidth="1"/);
    assert.match(sheet, /fitToHeight="0"/);
    assert.match(sheet, /orientation="landscape"/);
    assert.doesNotMatch(sheet, /\sscale="/);
  }
  assert.match(sheet1, /codeName="SheetOne"/);
  assert.match(sheet1, /custom="keep"/);
  assert.match(sheet1, /第一行完整内容/);
  assert.ok(sheet1.indexOf("</pageMargins>") < sheet1.indexOf("<pageSetup"));
  assert.match(sheet2, /第二个工作表/);
  assert.ok(sheet2.indexOf("<pageSetup") < sheet2.indexOf("<drawing"));
  assert.match(sheet3, /filterMode="1"/);
  assert.match(sheet3, /tabColor rgb="FFFF0000"/);
  assert.equal(await output.file("xl/workbook.xml").async("string"), await input.file("xl/workbook.xml").async("string"), "Workbook sheet list stays unchanged");

  const source = fs.readFileSync(path.join(__dirname, "..", "lib/material-document-preview.ts"), "utf8");
  assert.match(source, /full-pdf-v2-fit-spreadsheet-width/, "Existing cached spreadsheet PDFs are invalidated");
  assert.match(source, /xlsx:Calc MS Excel 2007 XML/, "Legacy XLS files are normalized before fitting");
  assert.match(source, /pdf:calc_pdf_Export/);
  console.log("PASS: every spreadsheet fits one page wide, all sheets and content preserved, old cache invalidated");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });

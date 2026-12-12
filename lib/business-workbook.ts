import JSZip from "jszip";
import * as XLSX from "xlsx";

type DayRow = { date: string; visitors: number | null; buyers: number | null; revenueCents: number | null };

const main = "http://schemas.openxmlformats.org";
const office = main + "/officeDocument/2006/relationships";
const pkg = main + "/package/2006/relationships";
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const sheetName = "经营分析";
const headings = ["日期（北京时间）", "访问浏览器数", "购买会员人数", "实际收入（元）"];
const chartColors = ["467465", "476A9A", "A5633E"];

function lineChart(rows: DayRow[], index: number, values: (number | null)[]) {
  const column = "BCD"[index];
  const dates = rows.map((row, i) => `<c:pt idx="${i}"><c:v>${row.date}</c:v></c:pt>`).join("");
  const numbers = values.map((value, i) => value == null ? "" :
    `<c:pt idx="${i}"><c:v>${value}</c:v></c:pt>`).join("");
  const end = rows.length + 1;
  return `${xml}<c:chartSpace xmlns:c="${main}/drawingml/2006/chart" xmlns:a="${main}/drawingml/2006/main">
    <c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${headings[index + 1]}</a:t></a:r></a:p></c:rich></c:tx></c:title>
    <c:plotArea><c:layout/><c:lineChart><c:grouping val="standard"/><c:ser><c:idx val="0"/><c:order val="0"/>
    <c:spPr><a:ln w="25000"><a:solidFill><a:srgbClr val="${chartColors[index]}"/></a:solidFill></a:ln></c:spPr>
    <c:cat><c:strRef><c:f>'${sheetName}'!$A$2:$A$${end}</c:f><c:strCache><c:ptCount val="${rows.length}"/>${dates}</c:strCache></c:strRef></c:cat>
    <c:val><c:numRef><c:f>'${sheetName}'!$${column}$2:$${column}$${end}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${rows.length}"/>${numbers}</c:numCache></c:numRef></c:val></c:ser>
    <c:axId val="1"/><c:axId val="2"/></c:lineChart>
    <c:catAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="b"/><c:crossAx val="2"/><c:crosses val="autoZero"/><c:tickLblSkip val="5"/></c:catAx>
    <c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling><c:axPos val="l"/><c:majorGridlines/><c:crossAx val="1"/><c:crosses val="autoZero"/></c:valAx>
    </c:plotArea><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`;
}

export async function businessWorkbook(rows: DayRow[]) {
  const worksheet = XLSX.utils.aoa_to_sheet([
    headings,
    ...rows.map((row) => [row.date, row.visitors, row.buyers, row.revenueCents == null ? null : row.revenueCents / 100]),
    [],
    ["访问列空白表示该日没有可核验的访问统计。"],
    ["已支付会员订单按付款日统计，购买会员人数按账号去重。"],
    ["实际收入为会员和资料实付金额，排除内部账号及退款订单。"]
  ]);
  worksheet["!cols"] = [{ wch: 23 }, { wch: 18 }, { wch: 18 }, { wch: 28 }];
  for (let i = 2; i <= rows.length + 1; i++) { if (worksheet["D" + i]) worksheet["D" + i].z = "0.00"; }
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  const zip = await JSZip.loadAsync(XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }));
  const sheet = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  const types = await zip.file("[Content_Types].xml")!.async("string");
  const rel = (id: number, type: string, target: string) =>
    `<Relationship Id="rId${id}" Type="${office}/${type}" Target="${target}"/>`;
  const rels = (content: string) => `${xml}<Relationships xmlns="${pkg}">${content}</Relationships>`;
  const override = (part: string, type: string) =>
    `<Override PartName="/xl/${part}" ContentType="application/vnd.openxmlformats-officedocument.drawingml.${type}+xml"/>`;
  zip.file("xl/worksheets/sheet1.xml", sheet.replace("</worksheet>", `<drawing xmlns:r="${office}" r:id="rId1"/></worksheet>`));
  zip.file("xl/worksheets/_rels/sheet1.xml.rels", rels(rel(1, "drawing", "../drawings/drawing1.xml")));
  const series = [rows.map((r) => r.visitors), rows.map((r) => r.buyers), rows.map((r) => r.revenueCents == null ? null : r.revenueCents / 100)];
  const anchors = series.map((values, index) => {
    const id = index + 1;
    const top = index * 18;
    zip.file(`xl/charts/chart${id}.xml`, lineChart(rows, index, values));
    const marker = (name: string, col: number, row: number) => `<xdr:${name}><xdr:col>${col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:${name}>`;
    return `<xdr:twoCellAnchor>${marker("from", 5, top)}${marker("to", 16, top + 17)}
      <xdr:graphicFrame><xdr:nvGraphicFramePr><xdr:cNvPr id="${id}" name="Chart ${id}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>
      <xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>
      <a:graphic><a:graphicData uri="${main}/drawingml/2006/chart"><c:chart xmlns:c="${main}/drawingml/2006/chart" r:id="rId${id}"/></a:graphicData></a:graphic>
      </xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`;
  });
  zip.file("xl/drawings/drawing1.xml", `${xml}<xdr:wsDr xmlns:xdr="${main}/drawingml/2006/spreadsheetDrawing" xmlns:a="${main}/drawingml/2006/main" xmlns:r="${office}">${anchors.join("")}</xdr:wsDr>`);
  zip.file("xl/drawings/_rels/drawing1.xml.rels", rels(series.map((_, i) => rel(i + 1, "chart", `../charts/chart${i + 1}.xml`)).join("")));
  zip.file("[Content_Types].xml", types.replace("</Types>", override("drawings/drawing1.xml", "drawing") +
    series.map((_, i) => override(`charts/chart${i + 1}.xml`, "chart")).join("") + "</Types>"));
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}


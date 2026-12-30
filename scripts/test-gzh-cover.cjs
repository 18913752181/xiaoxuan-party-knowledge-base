const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function loadCover() {
  const module = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, "../app/admin/gzh-editor/cover.ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  }).outputText;
  new Function("module", "exports", source)(module, module.exports);
  return module.exports;
}

function mockCanvas() {
  const calls = { drawImage: [], fillText: [], gradients: [] };
  const ctx = {
    font: "", fillStyle: "", textBaseline: "", shadowColor: "", shadowBlur: 0, shadowOffsetY: 0,
    fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {},
    measureText(text) {
      const size = Number(ctx.font.match(/(\d+(?:\.\d+)?)px/)?.[1] || 40);
      return { width: Array.from(text).reduce((width, char) => width + (/^[\x00-\xff]$/.test(char) ? 0.55 : 1), 0) * size };
    },
    createLinearGradient() {
      const gradient = { stops: [], addColorStop(offset, color) { this.stops.push([offset, color]); } };
      calls.gradients.push(gradient);
      return gradient;
    },
    drawImage(...args) { calls.drawImage.push(args); },
    fillText(...args) { calls.fillText.push({ args, font: ctx.font, fillStyle: ctx.fillStyle }); }
  };
  return { canvas: { getContext: () => ctx }, calls, ctx };
}

const cover = loadCover();
assert.equal(cover.coverStyles.party, "党政版");
assert.equal(cover.coverImage("meeting", "party"), "/images/gzh-cover/party-government.webp");
assert.equal(cover.coverImage("talk", "study"), "/images/gzh-cover/talk-study.webp");
assert.equal(cover.coverImage("list", "exchange"), "/images/gzh-cover/list.webp");
assert.equal(cover.chooseScene("发展党员工作流程"), "list");
assert.deepEqual(cover.coverTitleLines("基层党组织书记抓党建工作述职").length, 2);
assert.deepEqual(cover.coverTitleLines(""), []);

const party = mockCanvas();
const background = { width: 2400, height: 1024 };
cover.drawCover(party.canvas, "基层党组织书记\n抓党建工作述职", "meeting", background, undefined, "party");
assert.deepEqual(party.calls.drawImage[0], [background, 0, 0, 1800, 766], "Party artwork fills the cover without being shrunk into the old illustration slot");
for (const line of ["小宣同志", "党建实务", "基层党组织书记", "抓党建工作述职"]) {
  assert.ok(party.calls.fillText.some(call => call.args[0] === line), "Missing text: " + line);
}
assert.ok(party.calls.gradients.some(gradient => gradient.stops.some(stop => stop[1] === "#fff3c4")), "Party title uses the gold gradient");
assert.ok(party.calls.fillText.some(call => call.args[0] === "抓党建工作述职" && call.args[3] === 960 && call.font.includes("SimSun")), "Party title uses the serif face and dedicated text width");
assert.equal(party.ctx.shadowBlur, 0, "Shadow state is reset after drawing");

for (const title of ["", "2026年度基层党组织书记抓党建工作述职情况报告怎么写？", "第一行\n第二行\n第三行\n第四行\n第五行\n第六行"]) {
  const long = mockCanvas();
  assert.doesNotThrow(() => cover.drawCover(long.canvas, title, "meeting", background, undefined, "party"));
  const size = Number(long.ctx.font.match(/(\d+(?:\.\d+)?)px/)?.[1]);
  assert.ok(size >= 32 && size <= 140, "Title size stays bounded: " + size);
}

const study = mockCanvas();
cover.drawCover(study.canvas, "组织生活会\n怎么开？", "talk", { width: 627, height: 620 }, undefined, "study");
assert.notDeepEqual(study.calls.drawImage[0].slice(1), [0, 0, 1800, 766], "Existing illustrated styles keep their original composition");
assert.ok(study.calls.gradients.every(gradient => gradient.stops.every(stop => stop[1] !== "#fff3c4")), "Existing styles do not inherit party styling");

const generator = fs.readFileSync(path.join(__dirname, "../app/admin/gzh-editor/CoverGenerator.tsx"), "utf8");
assert.match(generator, /drawCover\(target, text, scene, art, subject, style\)/);
assert.match(generator, /overflow-y-auto/);
assert.match(generator, /封面栏目/);
assert.match(generator, /红金庄重版式/);
const asset = path.join(__dirname, "../public/images/gzh-cover/party-government.webp");
assert.ok(fs.existsSync(asset));
assert.ok(fs.statSync(asset).size < 200000, "Optimized party background stays lightweight");

console.log("PASS: party cover artwork, gold typography, bounded titles, legacy styles, mobile dialog and optimized asset");

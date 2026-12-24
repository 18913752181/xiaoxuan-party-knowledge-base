import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const filename = new URL("../lib/gzh-formatter.ts", import.meta.url);
const source = readFileSync(filename, "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  fileName: filename.pathname,
});
const { formatGzhArticle, GZH_LAYOUTS, getGzhColors } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

const occurrences = (value, search) => value.split(search).length - 1;
const textOf = (html) => html.replace(/<[^>]+>/g, "");

assert.equal(GZH_LAYOUTS.length, 2);
assert.equal(getGzhColors("xiaoxuan").length, 3);
assert.equal(getGzhColors("xuanzhi").length, 3);

const manual = formatGzhArticle("手动标记测试\n\n**重点**、==浅色标注==、__实线__、++虚线++和<u>兼容写法</u>。");
assert.match(manual.html, /font-weight:700/);
assert.match(manual.html, /background:#F4F8FA/);
assert.match(manual.html, /border-bottom:1px solid #4A86A0/);
assert.match(manual.html, /border-bottom:1px dashed #4A86A0/);
assert.equal(occurrences(manual.html, "border-bottom:1px solid #4A86A0"), 2);

const plainSource = "根据《中国共产党章程》和《中国共产党支部工作条例（试行）》，党员必须按时参加组织生活，不得无故缺席。";
const automatic = formatGzhArticle(`自动标注测试\n\n${plainSource}`);
assert.equal(occurrences(automatic.html, "border-bottom:1px dashed #4A86A0"), 2, "普通段落最多自动标注两处");
assert.ok(textOf(automatic.html).includes(plainSource), "自动标注不得改动原文");

const explicit = formatGzhArticle("显式优先测试\n\n__手工重点__和《中国共产党章程》应当同时保留。");
assert.equal(occurrences(explicit.html, "border-bottom:1px dashed #4A86A0"), 0, "手工标记的段落不再自动标注");
assert.match(explicit.html, /手工重点/);
assert.match(explicit.html, /中国共产党章程/);

const note = formatGzhArticle("提示块测试\n\n注意：党员不得无正当理由缺席组织生活，应当提前履行请假手续。");
assert.match(note.html, /background:#FFF9E9/);
assert.match(note.html, />注意</);
assert.match(note.html, /border-bottom:1px dashed #4A86A0/);

const structure = formatGzhArticle("结构测试\n\n## 第一章\n\n### 具体要求\n\n1. 应当按照规定完成学习任务。\n2. 必须及时整理学习记录。");
assert.equal(structure.headings, 1);
assert.match(structure.html, /width:64px/);
assert.match(structure.html, /border-bottom:1px dashed #D7E5EA/);
assert.match(structure.html, /border-left:3px solid #4FB3B3/);

const red = formatGzhArticle("配色测试\n\n党员应当认真参加组织生活，带头落实支部决议。", "", "party-red", "xiaoxuan");
assert.match(red.html, /border-bottom:1px dashed #B44A45/);
assert.match(red.html, /border-top:3px solid #C46A5E/);

const xuanzhi = formatGzhArticle("宣知测试\n\n++会议记录++应当真实完整，==重点问题==要持续跟进。", "", "fresh", "xuanzhi");
assert.match(xuanzhi.html, /border-bottom:1px dashed #A7D8C2/);
assert.match(xuanzhi.html, /color:#43A891/);

const unsafe = formatGzhArticle("安全测试\n\n<script>alert('x')</script>应当被当作普通文字。");
assert.ok(!unsafe.html.includes("<script>"));
assert.ok(unsafe.html.includes("&lt;script&gt;"));

console.log("公众号排版测试通过：双风格、三配色、手动标记、自动标注、提示块、章节结构和 HTML 转义均正常。");

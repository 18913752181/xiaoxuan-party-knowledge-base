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

assert.equal(GZH_LAYOUTS.length, 3);
assert.ok(GZH_LAYOUTS.some((layout) => layout.id === "diary" && layout.name === "小宣日记"));
assert.equal(getGzhColors("xiaoxuan").length, 3);
assert.equal(getGzhColors("xuanzhi").length, 3);
assert.equal(getGzhColors("diary").length, 3);

const manual = formatGzhArticle("手动标记测试\n\n**重点**、==浅色标注==、__实线__、++虚线++和<u>兼容写法</u>。");
assert.match(manual.html, /font-weight:700/);
assert.match(manual.html, /background:#F4F8FA/);
assert.match(manual.html, /border-bottom:1px solid #4A86A0/);
assert.match(manual.html, /border-bottom:1px dashed #43A891;padding-bottom:2px;font-weight:700/);
assert.equal(occurrences(manual.html, "border-bottom:1px solid #4A86A0"), 2);

const plainSource = "根据《中国共产党章程》和《中国共产党支部工作条例（试行）》，党员必须按时参加组织生活，不得无故缺席。";
const automatic = formatGzhArticle(`自动标注测试\n\n${plainSource}`);
assert.equal(occurrences(automatic.html, "border-bottom:1px dashed #43A891"), 2, "普通段落最多自动标注两处");
assert.match(automatic.html, /padding-bottom:2px;font-weight:700/);
assert.ok(textOf(automatic.html).includes(plainSource), "自动标注不得改动原文");

const layeredSource = "根据《中国共产党章程》开展学习，关键在于把制度执行到位。";
const layered = formatGzhArticle(`分层标注测试\n\n${layeredSource}`);
assert.match(layered.html, /<strong style="color:#4A86A0;font-weight:700;">关键在于把制度执行到位<\/strong>/, "核心判断使用主题色加粗");
assert.match(layered.html, /background:#F4F8FA;color:#4A86A0;padding:1px 4px/, "制度名称使用浅色底标注");
assert.equal(occurrences(layered.html, "border-bottom:1px dashed #43A891"), 0, "无行动要求时不画多余虚线");
assert.ok(textOf(layered.html).includes(layeredSource), "分层标注不得改动原文");

const actionSource = "及时整理入党申请人的有关材料，并做好移交工作。";
const action = formatGzhArticle(`普通行动句测试\n\n${actionSource}`);
assert.match(action.html, /<strong style="color:#43A891;border-bottom:1px dashed #43A891;padding-bottom:2px;font-weight:700;">及时整理入党申请人的有关材料<\/strong>/, "普通行动句也应有加粗虚线重点");
assert.ok(textOf(action.html).includes(actionSource));

const inlineAction = formatGzhArticle("句中行动句测试\n\n原单位党组织及时整理入党申请人的有关材料，并做好移交工作。");
assert.match(inlineAction.html, /<strong style="color:#43A891;border-bottom:1px dashed #43A891;padding-bottom:2px;font-weight:700;">及时整理入党申请人的有关材料<\/strong>/, "句中的普通行动要求也使用绿色虚线");

const shortAction = formatGzhArticle("短行动句测试\n\n认真做好接收登记。");
assert.match(shortAction.html, /<strong style="color:#43A891;border-bottom:1px dashed #43A891;padding-bottom:2px;font-weight:700;">认真做好接收登记<\/strong>/, "简短行动句也应保留重点");

const lead = formatGzhArticle("普通导语测试\n\n支部工作要形成闭环，确保每项任务都有人跟进。");
assert.match(lead.html, /<strong style="color:#4A86A0;font-weight:700;">支部工作要形成闭环<\/strong>/, "无特殊关键词时使用段落导语作为重点");

const explicit = formatGzhArticle("显式优先测试\n\n__手工重点__和《中国共产党章程》应当同时保留。");
assert.equal(occurrences(explicit.html, "border-bottom:1px dashed #43A891"), 0, "手工标记的段落不再自动标注");
assert.match(explicit.html, /手工重点/);
assert.match(explicit.html, /中国共产党章程/);

const note = formatGzhArticle("提示块测试\n\n注意：党员不得无正当理由缺席组织生活，应当提前履行请假手续。");
assert.match(note.html, /background:#FFF9E9/);
assert.match(note.html, />注意</);
assert.match(note.html, /border-bottom:1px dashed #43A891/);

const structure = formatGzhArticle("结构测试\n\n## 第一章\n\n### 具体要求\n\n1. 应当按照规定完成学习任务。\n2. 必须及时整理学习记录。");
assert.equal(structure.headings, 1);
assert.doesNotMatch(structure.html, /width:64px/);
assert.doesNotMatch(structure.html, /border-bottom:1px dashed #D7E5EA/);
assert.match(structure.html, /border-left:3px solid #4FB3B3/);

// 用户截图场景：02 是章节，下面的 1、2、3 是分点，不能再提升为章节。
const screenshotCase = formatGzhArticle("党组织关系转接\n02 原单位和现单位党组织分别需要做什么？\n1 原单位党组织\n应当及时向党员本人说明转接要求。\n2 现单位党组织\n必须及时核验党员组织关系介绍信。\n3 其他有关党组织\n应当按照规定做好衔接工作。");
assert.equal(screenshotCase.headings, 1, "普通数字分点不得误识别为章节");
assert.equal(occurrences(screenshotCase.html, "font-size:22px"), 1, "只能保留一个章节编号");
assert.match(screenshotCase.html, />01<\/span>/);
assert.match(screenshotCase.html, />02<\/span>/);
assert.match(screenshotCase.html, />03<\/span>/);
assert.match(screenshotCase.html, /font-size:16px;line-height:1.8;font-weight:700;color:#4A86A0/, "分点标题使用主题色");
assert.doesNotMatch(screenshotCase.html, /width:64px/);

const zeroPaddedSequence = formatGzhArticle("党组织关系转接\n02 原单位和现单位党组织分别需要做什么？\n01 原单位党组织\n应当及时整理入党申请人的有关材料。\n02 现单位党组织\n必须认真做好接收登记。\n03 其他有关党组织\n应当按照规定做好衔接工作。");
assert.equal(zeroPaddedSequence.headings, 1, "02→01 后的 02、03 都必须保持为分点");
assert.equal(occurrences(zeroPaddedSequence.html, "font-size:22px"), 1);
assert.match(zeroPaddedSequence.html, />01<\/span>/);
assert.match(zeroPaddedSequence.html, />02<\/span>/);
assert.match(zeroPaddedSequence.html, />03<\/span>/);

const explicitFollowingChapter = formatGzhArticle("明确后续章节\n02 第二章\n01 第一个分点\n分点正文。\n02 第二个分点\n分点正文。\n## 03 后续正式章节\n正文内容。");
assert.equal(explicitFollowingChapter.headings, 2, "Markdown 标题可结束嵌套分点并开始正式章节");
assert.match(explicitFollowingChapter.html, /后续正式章节/);

const explicitReset = formatGzhArticle("明确标题测试\n02 第二章\n## 01 明确重新开始的小节\n正文内容。");
assert.equal(explicitReset.headings, 2, "Markdown 标题允许明确重新编号");

const ordinarySentence = formatGzhArticle("普通句子测试\n\n这条需要继续跟进的普通句子长度已经超过十六个字，不应随便画线。");
assert.doesNotMatch(ordinarySentence.html, /border-bottom:1px dashed #43A891/);

const red = formatGzhArticle("配色测试\n\n党员应当认真参加组织生活，带头落实支部决议。", "", "party-red", "xiaoxuan");
assert.match(red.html, /border-bottom:1px dashed #43A891/);
assert.match(red.html, /border-top:3px solid #C46A5E/);

const xuanzhi = formatGzhArticle("宣知测试\n\n++会议记录++应当真实完整，==重点问题==要持续跟进。", "", "fresh", "xuanzhi");
assert.match(xuanzhi.html, /border-bottom:1px dashed #A7D8C2/);
assert.match(xuanzhi.html, /color:#43A891/);

const diarySource = "第52周复盘：再见了2026年！\nHi，我是小宣。\n01 本周的完成清单如下：\n1. 完成年度资料整理。\n2. ==复盘重点问题==，**保留真实感受**。\n> 记录工作，也记录生活。\n小宣提醒：及时整理入党申请人的有关材料。";
const diary = formatGzhArticle(diarySource, "", "fresh", "diary");
assert.equal(diary.title, "第52周复盘：再见了2026年！");
assert.match(diary.html, /小宣日记 · 记录日常/);
assert.match(diary.html, /border-radius:50%/);
assert.match(diary.html, /color:#6F8F72;border-bottom:2px solid #B7D8BE/);
assert.match(diary.html, /- END -/);
assert.match(diary.html, /感谢阅读，我们下一篇见/);
assert.doesNotMatch(diary.html, /党务知识 · 专题学习/);
assert.doesNotMatch(diary.html, /border-bottom:1px dashed #43A891/, "日记风格不套用党务自动标注");
assert.ok(textOf(diary.html).includes("Hi，我是小宣。"));
assert.ok(textOf(diary.html).includes("及时整理入党申请人的有关材料"), "日记提示块不得改写原文");

const unsafe = formatGzhArticle("安全测试\n\n<script>alert('x')</script>应当被当作普通文字。");
assert.ok(!unsafe.html.includes("<script>"));
assert.ok(unsafe.html.includes("&lt;script&gt;"));

console.log("公众号排版测试通过：三种风格、三配色、小宣日记、手动标记、自动标注、提示块、章节结构和 HTML 转义均正常。");

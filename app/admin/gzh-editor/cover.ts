export const scenes = {
  talk: "谈心谈话", ledger: "收支账本", meeting: "会议研讨", list: "材料核对",
  vote: "投票表决", transfer: "关系转接", archive: "档案管理", lecture: "党课宣讲",
  data: "统计填报", calendar: "日程安排", writing: "文稿撰写", review: "检查分析", service: "群众服务"
};
export type Scene = keyof typeof scenes;

export const coverStyles = { exchange: "交流版", study: "研读版" };
export type CoverStyle = keyof typeof coverStyles;

export function coverImage(scene: Scene, style: CoverStyle) {
  const variant = style === "study" && (scene === "talk" || scene === "meeting") ? "-study" : "";
  return "/images/gzh-cover/" + scene + variant + ".webp";
}

export function chooseScene(title: string): Scene {
  if (/谈话|答疑|交流|访谈|点评|沟通/.test(title)) return "talk";
  if (/转接|转入|转出|介绍信|组织关系/.test(title)) return "transfer";
  if (/选举|投票|表决|选票|计票|补选|增补/.test(title)) return "vote";
  if (/档案|归档|卷宗|留存/.test(title)) return "archive";
  if (/党课|宣讲|授课|讲稿/.test(title)) return "lecture";
  if (/统计|填报|年报|数据|报表/.test(title)) return "data";
  if (/日程|时间|期限|计划|安排|何时|多久/.test(title)) return "calendar";
  if (/怎么写|如何写|撰写|写作|发言稿|文稿|报告|总结/.test(title)) return "writing";
  if (/督查|检查|考核|评议|分析|整改|复盘/.test(title)) return "review";
  if (/群众|服务|社区|退休|慰问|走访/.test(title)) return "service";
  if (/党费|收支|账本|财务|经费|收入|预算|报销/.test(title)) return "ledger";
  if (/流程|步骤|清单|材料|表格|发展党员/.test(title)) return "list";
  return "meeting";
}

const ink = "#172f38";
const red = "#b34030";
const paper = "#f9f4e7";
const font = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

const columns: Record<Scene, string> = {
  talk: "党务答疑", ledger: "党费管理", meeting: "党建实务", list: "材料指南",
  vote: "选举实务", transfer: "组织关系", archive: "档案管理", lecture: "党课学习",
  data: "党内统计", calendar: "工作安排", writing: "材料写作", review: "工作检查", service: "基层服务"
};

export function drawCover(canvas: HTMLCanvasElement, title: string, scene: Scene, image: HTMLImageElement, subject?: string) {
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 1800, 766);
  ctx.textBaseline = "middle";
  ctx.fillStyle = red;
  ctx.fillRect(100, 91, 12, 48);
  ctx.font = "bold 40px " + font;
  ctx.fillStyle = ink;
  ctx.fillText("小宣同志", 136, 116);
  ctx.fillStyle = "#786753";
  ctx.fillRect(330, 96, 2, 40);
  ctx.font = "36px " + font;
  ctx.fillText(subject || columns[scene], 366, 116, 580);
  const scale = Math.min(760 / image.width, 645 / image.height);
  const w = image.width * scale;
  const h = image.height * scale;
  ctx.drawImage(image, 1370 - w / 2, 395 - h / 2, w, h);
  ctx.fillStyle = red;
  ctx.fillRect(100, 648, 94, 9);
  ctx.fillStyle = "#d4c8b3";
  ctx.fillRect(194, 651, 691, 2);
  ctx.font = "bold 40px " + font;

  const lines = title.trim().split(/\n+/).filter(Boolean);
  if (lines.length === 1 && lines[0].length > 8) {
    const line = lines[0];
    const midpoint = line.length / 2;
    const positions = Array.from(line, (_, index) => index).slice(1);
    const words = typeof Intl.Segmenter === "function"
      ? Array.from(new Intl.Segmenter("zh-CN", { granularity: "word" }).segment(line), word => word.index).slice(1)
      : positions;
    const split = words.filter(index => !/^[，。？！、：；）】”]/.test(line.slice(index)))
      .sort((a, b) => Math.abs(a - midpoint) - Math.abs(b - midpoint))[0] ?? Math.round(midpoint);
    lines.splice(0, 1, line.slice(0, split), line.slice(split));
  }
  if (lines.length > 3 || lines.some(line => line.length > 13)) {
    const chars = Array.from(lines.join(""));
    const count = Math.min(4, Math.ceil(chars.length / 10));
    lines.length = 0;
    for (let i = 0; i < count; i++) {
      lines.push(chars.slice(Math.round(i * chars.length / count), Math.round((i + 1) * chars.length / count)).join(""));
    }
  }
  const sizeLimit = 420 / Math.max(1, lines.length * 1.26);
  let size = Math.min(126, sizeLimit);
  const longest = Math.max(...lines.map(line => ctx.measureText(line).width));
  size = Math.min(size, Math.floor(850 * 40 / longest));
  ctx.font = "bold " + size + "px " + font;
  lines.forEach((line, index) => {
    ctx.fillStyle = index === 0 ? ink : red;
    ctx.fillText(line, 100, 395 + (index - (lines.length - 1) / 2) * size * 1.26, 850);
  });
}

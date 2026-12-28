export const scenes = {
  talk: "谈心谈话", ledger: "收支账本", meeting: "会议研讨", list: "材料核对"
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
  if (/党费|收支|账本|财务|经费|收入|预算|报销/.test(title)) return "ledger";
  if (/会议|大会|生活会|党课|研讨|学习|述职|培训/.test(title)) return "meeting";
  if (/流程|步骤|清单|材料|表格|选举|发展党员/.test(title)) return "list";
  return "meeting";
}

const ink = "#172f38";
const red = "#b34030";
const paper = "#f9f4e7";
const font = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

const columns: Record<Scene, string> = {
  talk: "党务答疑", ledger: "党费管理", meeting: "党建实务", list: "材料指南"
};

export function drawCover(canvas: HTMLCanvasElement, title: string, scene: Scene, image: HTMLImageElement) {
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
  ctx.fillText(columns[scene], 366, 116);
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
  let size = lines.length > 2 ? 92 : 126;
  const longest = Math.max(...lines.map(line => ctx.measureText(line).width));
  size = Math.min(size, Math.floor(850 * 40 / longest));
  ctx.font = "bold " + size + "px " + font;
  lines.forEach((line, index) => {
    ctx.fillStyle = index === 0 ? ink : red;
    ctx.fillText(line, 100, 395 + (index - (lines.length - 1) / 2) * size * 1.26, 850);
  });
}

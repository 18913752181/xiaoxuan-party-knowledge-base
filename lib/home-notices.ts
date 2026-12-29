export type Notice = { title: string; href: string };

export const defaultNotices = [
  { title: "民主生活会资料包已上线", href: "/membership/materials?slug=production-49231dc0-64e9-4ee3-ae82-42484e9428a9" },
  { title: "年卡会员可在线预览全文", href: "/membership/payment" }
];

export function parseNotices(value: unknown): Notice[] {
  if (!Array.isArray(value) || value.length > 10) throw new Error("最多设置 10 条公告");
  return value.map(item => {
    const title = typeof item?.title === "string" ? item.title.trim() : "";
    const href = typeof item?.href === "string" ? item.href.trim() : "";
    if (!title || title.length > 60 || /[\r\n]/.test(title)) throw new Error("公告文字须为 1 到 60 个字");
    if (href && (!/^\/(?![\/\\])[^\s\\]*$/.test(href) || href.length > 500)) throw new Error("请填写以 / 开头的站内链接");
    return { title, href };
  });
}

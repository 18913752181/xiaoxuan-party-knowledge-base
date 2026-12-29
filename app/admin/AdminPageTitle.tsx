"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

const titles: Record<string, string> = {
  "/admin/notices": "首页公告",
  "/admin": "后台首页",
  "/admin/materials": "资料管理",
  "/admin/new": "新增资料",
  "/admin/production": "资料生产中心",
  "/admin/production/resources": "历史候选资源",
  "/admin/gzh-editor": "公众号排版",
  "/admin/orders": "订单管理",
  "/admin/stats": "数据统计",
  "/admin/questions": "问题管理",
  "/admin/topics": "专题管理",
  "/admin/education-bases": "教育基地管理",
  "/admin/education-bases/location-review": "基地位置审核",
  "/admin/work-cat": "工作小猫",
  "/admin/work-panorama": "工作全景管理",
  "/admin/dimmo-expressions": "Dimmo 表情库"
};

export default function AdminPageTitle() {
  const pathname = usePathname();
  useEffect(() => {
    const title = titles[pathname] ?? (pathname.startsWith("/admin/production/edit/") ? "待审资料编辑" : "资料编辑");
    document.title = title + " | 小宣资料库";
  }, [pathname]);
  return null;
}

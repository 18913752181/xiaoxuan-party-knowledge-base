export type Source = {
  id: string; name: string; hosts: string[]; seeds: string[];
  mode: "manual" | "public_metadata"; enabled: boolean;
  access_evidence: string; access_checked_at: string | null;
  interval_seconds: number; max_pages: number;
};
export type Candidate = {
  id: string; source_id: string; url: string; title: string; publisher: string;
  published_date: string; summary: string; file_type: string;
  category: string; topic: string; tags: string[];
  line: "knowledge" | "material";
  rights: "unknown" | "index_only" | "original" | "commercial_licensed";
  rights_evidence: string; policy_status: "unverified" | "verified" | "outdated";
  policy_basis: string; policy_checked_at: string | null;
  scores: Record<string, number>; score: number; analysis: string; analysis_method: string;
  content_hash: string; duplicate_of: string; status: string; revision: number;
  reviewed_revision: number | null; staged_file: { name: string; path: string; sha256: string; form?: Record<string, string | boolean> } | null;
  material_slug: string | null; publish_token: string | null;
  discovered_at: string; updated_at: string;
};
export type Task = {
  id: string; kind: string;
  payload: { source_id?: string; candidate_id?: string; queue?: string[]; visited?: string[] };
  attempts: number; lease_token: string;
};
export type Settings = { enabled: boolean; daily_requests: number; daily_ai_calls: number; weights: Record<string, number> };

export const categories = [
  ["发展党员", "发展党员", "申请入党", "积极分子", "发展对象", "预备党员", "转正"],
  ["三会一课", "三会一课", "支部党员大会", "支委会", "党小组会", "党课"],
  ["组织生活会与民主评议党员", "组织生活会", "组织生活会", "民主评议", "谈心谈话", "整改清单"],
  ["党支部换届与委员补选", "换届选举", "换届", "补选", "选举", "请示", "选票"],
  ["党员教育管理", "支部建设", "党员教育", "组织关系", "党费", "流动党员"],
  ["主题党日与党建活动", "主题党日", "主题党日", "志愿服务", "党建活动"],
  ["党建工作总结与计划", "支部建设", "党建总结", "年度计划", "工作总结", "工作计划"],
  ["党建述职与党建调研", "支部建设", "述职", "调研", "基层党建"],
  ["党风廉政建设与巡察整改", "支部建设", "廉政", "巡察", "纪律", "监督"],
  ["党建品牌与联建共建", "支部建设", "品牌", "联建", "共建", "融合"],
  ["党内法规制度与实务指导", "支部建设", "党内法规", "条例", "规定", "办法", "工作指引"],
  ["党建工作表格与实用工具", "支部建设", "台账", "清单", "记录表", "工具"]
] as const;
export const sourceHosts = ["www.12371.cn", "news.12371.cn", "fuwu.12371.cn", "cpc.people.com.cn", "zzb.tjnu.edu.cn", "zzb.gduf.edu.cn", "www.bjszjggw.gov.cn", "www.gwsoso.com", "gwsoso.com"];

export function resourceLine(title: string) {
  const name = title.trim().replace(/[》）)]$/, "");
  return /(?:模板|范例|范文|清单|台账|流程|样表|案例|解读)/.test(name) ||
    !/(?:党章|条例|规定|办法|规则|细则|准则|制度)(?:[（(]试行)?$/.test(name)
    ? "material" : "knowledge";
}

export function canonicalUrl(value: string, hosts: readonly string[] = sourceHosts) {
  if (value.length > 2048) throw new Error("来源链接过长");
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port || !hosts.includes(url.hostname)) throw new Error("链接必须来自已配置的公开来源");
  url.hash = "";
  for (const key of Array.from(url.searchParams.keys())) if (/^(utm_|spm|from$)/i.test(key)) url.searchParams.delete(key);
  url.searchParams.sort();
  return url.href;
}

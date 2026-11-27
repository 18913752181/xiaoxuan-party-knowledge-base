import { lookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { request as httpRequest } from "node:http";
import { canonicalUrl, type Source } from "./types";

const agent = "XuanZhiDiscovery/1.0 (+https://xiaoxuanvip.com)";
const lastRequest = new Map<string, number>();
const siteInterval = new Map<string, number>();
export function publicIpv4(ip: string) {
  const n = ip.split(".").map(Number);
  if (n.length !== 4 || n.some((v) => !Number.isInteger(v) || v < 0 || v > 255)) return false;
  return !(n[0] === 0 || n[0] === 10 || n[0] === 127 || n[0] >= 224 ||
    (n[0] === 169 && n[1] === 254) || (n[0] === 172 && n[1] >= 16 && n[1] <= 31) ||
    (n[0] === 192 && [0, 168].includes(n[1])) || (n[0] === 100 && n[1] >= 64 && n[1] <= 127) ||
    (n[0] === 198 && [18, 19, 51].includes(n[1])) || (n[0] === 203 && n[1] === 0 && n[2] === 113));
}
export function robotsAllows(text: string, target: string) {
  const groups: Array<{ agents: string[]; rules: Array<{ allow: boolean; path: string }> }> = [];
  let current = { agents: [] as string[], rules: [] as Array<{ allow: boolean; path: string }> };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split("#")[0].trim();
    const cut = line.indexOf(":");
    if (cut < 0) continue;
    const key = line.slice(0, cut).toLowerCase(), value = line.slice(cut + 1).trim();
    if (key === "user-agent") {
      if (!value) continue;
      if (current.rules.length) { groups.push(current); current = { agents: [], rules: [] }; }
      current.agents.push(value.toLowerCase());
    } else if (["allow", "disallow"].includes(key) && value && current.agents.length) current.rules.push({ allow: key === "allow", path: value });
  }
  groups.push(current);
  const specific = groups.filter((group) => group.agents.some((name) => name !== "*" && agent.toLowerCase().includes(name)));
  const applicable = specific.length ? specific : groups.filter((group) => group.agents.includes("*"));
  let decision = true, longest = -1;
  for (const rule of applicable.flatMap((group) => group.rules)) {
    const end = rule.path.endsWith("$");
    const expression = rule.path.replace(/\$$/, "").split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*");
    if (new RegExp("^" + expression + (end ? "$" : "")).test(target) && (rule.path.length > longest || (rule.path.length === longest && rule.allow))) {
      decision = rule.allow; longest = rule.path.length;
    }
  }
  return decision;
}

async function rawGet(value: string, reserve: () => Promise<boolean>, interval: number) {
  const url = new URL(value);
  const wait = Math.max(interval, siteInterval.get(url.hostname) || 0) * 1000 - (Date.now() - (lastRequest.get(url.hostname) || 0));
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  if (!await reserve()) throw new Error("每日采集预算已用完或系统已暂停");
  lastRequest.set(url.hostname, Date.now());
  const addresses = await lookup(url.hostname, { family: 4, all: true });
  if (!addresses.length || addresses.some(({ address }) => !publicIpv4(address))) throw new Error("来源解析到非公开网络地址");
  const pinned = addresses[0];
  return new Promise<{ status: number; location: string; type: string; body: string }>((resolve, reject) => {
    const request = (url.protocol === "https:" ? httpsRequest : httpRequest)(url, {
      headers: { "User-Agent": agent, Accept: "text/html,text/plain", "Accept-Encoding": "identity" },
      family: 4,
      lookup: (_host, _options, callback) => callback(null, pinned.address, pinned.family)
    }, (response) => {
      const parts: Buffer[] = [];
      let size = 0;
      response.on("data", (part: Buffer) => {
        size += part.length;
        if (size > 512_000) { request.destroy(new Error("来源页面超过元数据提取上限")); return; }
        parts.push(part);
      });
      response.on("error", reject);
      response.on("aborted", () => reject(new Error("来源响应已中断")));
      response.on("end", () => {
        const type = response.headers["content-type"] || "";
        const bytes = Buffer.concat(parts);
        const encoding = type.match(/charset=([^;\s]+)/i)?.[1] || (bytes.subarray(0, 1500).toString().match(/charset=["']?([\w-]+)/i)?.[1]) || "utf-8";
        let body: string;
        try { body = new TextDecoder(encoding).decode(bytes); } catch { body = bytes.toString("utf8"); }
        resolve({ status: response.statusCode || 0, location: response.headers.location || "", type, body });
      });
    });
    const deadline = setTimeout(() => request.destroy(new Error("来源请求超过20秒")), 20_000);
    request.on("close", () => clearTimeout(deadline));
    request.setTimeout(15_000, () => request.destroy(new Error("来源响应超时")));
    request.on("error", reject);
    request.end();
  });
}

export async function fetchMetadataPage(value: string, source: Source, reserve: () => Promise<boolean>) {
  if (source.mode !== "public_metadata" || !source.access_checked_at || !source.access_evidence) throw new Error("该来源只允许人工导入元数据");
  let url = canonicalUrl(value, source.hosts);
  for (let redirects = 0; redirects < 4; redirects++) {
    const parsed = new URL(url);
    const robots = await rawGet(parsed.origin + "/robots.txt", reserve, source.interval_seconds);
    if (robots.status !== 404 && (robots.status !== 200 || /<html|captcha/i.test(robots.body) || !robotsAllows(robots.body, decodeURI(parsed.pathname) + parsed.search))) throw new Error("robots 禁止访问或无法确认访问条件");
    const delays = Array.from(robots.body.matchAll(/^crawl-delay:\s*([\d.]+)/gim), (match) => Number(match[1]));
    const delay = Math.max(source.interval_seconds, ...delays);
    if (!Number.isFinite(delay) || delay > 60 || /^request-rate:/im.test(robots.body)) throw new Error("来源频率规则需要人工核验");
    siteInterval.set(parsed.hostname, delay);
    const page = await rawGet(url, reserve, delay);
    if (page.status >= 300 && page.status < 400 && page.location) {
      url = canonicalUrl(new URL(page.location, url).href, source.hosts); continue;
    }
    if (page.status !== 200) throw new Error("来源状态 " + page.status + "，请人工处理访问限制");
    if (!/text\/(html|plain)|application\/xhtml\+xml/i.test(page.type)) throw new Error("仅采集公开页面元数据，不下载外部文件");
    if (/captcha|验证后访问|访问过于频繁|安全验证/i.test(page.body.slice(0, 6000))) throw new Error("来源要求验证，已停止采集");
    return { html: page.body, url };
  }
  throw new Error("来源重定向次数过多");
}

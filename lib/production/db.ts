// Shared by the independent worker and authenticated server routes.
export class ProductionDb {
  private base: string;
  private key: string;
  constructor() {
    this.base = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/rest\/v1\/?$/, "").replace(/\/$/, "");
    this.key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
    if (!this.base || !this.key) throw new Error("生产中心数据库未配置");
  }
  async request<T>(resource: string, method = "GET", body?: unknown, prefer = "return=representation"): Promise<T> {
    const response = await fetch(this.base + "/rest/v1/" + resource, {
      method, headers: { apikey: this.key, Authorization: "Bearer " + this.key, "Content-Type": "application/json", Prefer: prefer },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000), cache: "no-store"
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(String(data.message || "生产中心数据库请求失败").slice(0, 250));
    }
    const text = await response.text();
    return text ? JSON.parse(text) as T : undefined as T;
  }
  rows<T>(table: string, params: Record<string, string> = {}) {
    return this.request<T[]>(table + "?" + new URLSearchParams(params));
  }
  rpc<T>(name: string, body: unknown = {}) { return this.request<T>("rpc/" + name, "POST", body); }
  async rpcOne<T>(name: string, body: unknown) {
    const data = await this.rpc<T | T[]>(name, body);
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) throw new Error("数据库未返回候选记录");
    return row;
  }
  insert<T>(table: string, body: unknown, ignoreDuplicates = false) {
    const conflict = table === "production_candidates" ? "url" : table === "production_tasks" ? "dedupe_key" : table === "production_sources" ? "id" : "";
    const resource = ignoreDuplicates && conflict ? table + "?on_conflict=" + conflict : table;
    return this.request<T[]>(resource, "POST", body, ignoreDuplicates ? "resolution=ignore-duplicates,return=representation" : "return=representation");
  }
  update<T>(table: string, filters: Record<string, string>, body: unknown) {
    return this.request<T[]>(table + "?" + new URLSearchParams(filters), "PATCH", body);
  }
}

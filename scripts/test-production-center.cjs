const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "..");

function load(file, mocks = {}) {
  const module = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(path.join(root, file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }
  }).outputText;
  new Function("require", "module", "exports", source)((id) => mocks[id] || require(id), module, module.exports);
  return module.exports;
}
async function main() {
  const types = load("lib/production/types.ts");
  const extract = load("lib/production/extract.ts", { "./types": types });
  const net = load("lib/production/net.ts", { "./types": types });
  assert.equal(types.canonicalUrl("https://www.12371.cn/a?utm_source=x&b=2#top"), "https://www.12371.cn/a?b=2");
  for (const url of ["https://127.0.0.1/a", "https://www.12371.cn.evil.test/a", "https://user:pass@www.12371.cn/a", "file:///etc/passwd"]) assert.throws(() => types.canonicalUrl(url));
  for (const ip of ["127.0.0.1", "10.0.0.1", "169.254.169.254", "172.16.0.1", "192.168.1.1", "100.64.0.1", "0.0.0.0", "::1"]) assert.equal(net.publicIpv4(ip), false);
  assert.equal(net.publicIpv4("1.1.1.1"), true);
  assert.equal(net.robotsAllows("User-agent: *\nDisallow: /private\nAllow: /private/open", "/private/x"), false);
  assert.equal(net.robotsAllows("User-agent: *\nDisallow: /private\nAllow: /private/open", "/private/open"), true);
  assert.equal(net.robotsAllows("User-agent: XuanZhiDiscovery\nDisallow: /\nUser-agent: *\nAllow: /", "/a"), false);
  assert.equal(net.robotsAllows("User-agent: *\nDisallow: /*.pdf$", "/a.pdf"), false);
  const html = '<meta property="og:title" content="发展党员工作指引"><meta name="description" content="公开元数据简介"><meta name="pubdate" content="2026-01-01"><a href="/2026/a.shtml">发展党员工作流程</a><script>盗取密钥</script>';
  const metadata = extract.extractMetadata(html, "https://www.12371.cn/example");
  assert.equal(metadata.title, "发展党员工作指引");
  assert.equal(metadata.published_date, "2026-01-01");
  assert.equal(extract.extractLinks(html, metadata.url, ["www.12371.cn"]).length, 1);
  assert(!extract.plainText(html).includes("盗取密钥"));
  assert.equal(extract.titleSimilarity("支部换届选举请示", "支部换届选举请示"), 1);
  const analysis = extract.ruleAnalysis(metadata.title, metadata.summary, true, { authority: 30, practicality: 35, recency: 20, completeness: 15 });
  assert.equal(analysis.topic, "发展党员");
  for (const status of [401, 403]) {
    const guard = { requireAdmin: async () => ({ ok: false, response: new Response("denied", { status }) }) };
    const mocks = {
      "@/lib/admin-auth": guard, "@/lib/topics": {}, "@/lib/production/types": types,
      "@/lib/production/service": { productionDb: () => { throw Error("Unauthorized database access"); } },
      "next/cache": {}
    };
    const route = load("app/api/admin/production/route.ts", mocks);
    const fileRoute = load("app/api/admin/production/[id]/file/route.ts", mocks);
    assert.equal((await route.GET(new Request("http://localhost/api/admin/production"))).status, status);
    assert.equal((await route.POST(new Request("http://localhost/api/admin/production", { method: "POST" }))).status, status);
    assert.equal((await fileRoute.GET(new Request("http://localhost/file"), { params: { id: "missing" } })).status, status);
    assert.equal((await fileRoute.POST(new Request("http://localhost/file", { method: "POST" }), { params: { id: "missing" } })).status, status);
  }

  const testRoot = path.join(root, ".production-worker");
  fs.mkdirSync(testRoot, { recursive: true });
  const previous = process.cwd(), temporary = fs.mkdtempSync(path.join(testRoot, "content-test-"));
  try {
    process.chdir(temporary);
    const content = load("lib/content-units.ts");
    const draft = await content.createContentUnit({ title: "待审核资料", category: "测试", status: "draft" });
    const hidden = await content.createContentUnit({ title: "已撤回资料", category: "测试", status: "hidden" });
    const published = await content.createContentUnit({ title: "公开资料", category: "测试", status: "published" });
    assert.equal(await content.getContentUnitBySlug(draft.slug), null);
    assert.equal(await content.getContentUnitBySlug(hidden.slug), null);
    assert.deepEqual((await content.listContentUnits()).map((item) => item.slug), [published.slug]);
    assert.equal((await content.listContentUnits({ includeHidden: true })).length, 3);
    const input = { title: "审核后生成节点", category: "测试", status: "draft", productionId: "12345678-1234-1234-1234-123456789012" };
    const created = await content.createContentUnit(input);
    assert.equal(created.slug, "production-" + input.productionId);
    assert.equal(await content.getContentUnitBySlug(created.slug), null);
    await assert.rejects(content.createContentUnit(input), /already exists/);
    await content.updateContentUnitMeta(created.slug, { status: "published", hidden: false });
    assert(await content.getContentUnitBySlug(created.slug));
  } finally {
    process.chdir(previous);
    assert.equal(path.dirname(temporary), testRoot);
    fs.rmSync(temporary, { recursive: true, force: true });
  }
  console.log("PASS URL scope, SSRF address checks, robots precedence, extraction, categorization, draft privacy and deterministic publication");

  if (!process.argv[2]) throw Error("Pass an isolated @electric-sql/pglite package path to test SQL.");
  const { PGlite } = require(process.argv[2]);
  const db = new PGlite();
  const admin = "12345678-0000-0000-0000-000000000001", ordinary = "12345678-0000-0000-0000-000000000002";
  const q = async (sql, params = []) => (await db.query(sql, params)).rows;
  try {
    await db.exec("create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key); create table profiles(id uuid primary key references auth.users, is_admin boolean default false);");
    await q("insert into auth.users values($1),($2)", [admin, ordinary]);
    await q("insert into profiles values($1,true),($2,false)", [admin, ordinary]);
    await db.exec(fs.readFileSync(path.join(root, "supabase/051_production_center.sql"), "utf8"));
    assert.equal((await q("select count(*)::int as n from production_sources"))[0].n, 5);
    assert.equal((await q("select production_reserve('request') as ok"))[0].ok, false);
    assert.equal((await q("select production_reserve('ai') as ok"))[0].ok, false);
    assert.equal((await q("select * from production_claim()")).length, 0);
    const item = (await q("insert into production_candidates(source_id,url,title,summary,rights) values('12371','https://www.12371.cn/test','测试公开索引','这是用于核验人工审核状态流转的公开资源索引简介，不包含原文内容。','index_only') returning *"))[0];
    const review = (revision, actor, action, changes = {}, confirm = {}) => q("select * from production_review($1,$2,$3,$4,$5,$6)", [item.id, revision, actor, action, changes, confirm]);
    await assert.rejects(review(1, ordinary, "approve"), /admin_required/);
    await assert.rejects(review(1, admin, "approve"), /confirmation_required/);
    const approved = (await review(1, admin, "approve", {}, { content: true, rights: true }))[0];
    assert.equal(approved.status, "approved");
    const edited = (await review(1, admin, "edit", { summary: "编辑之后必须重新审核公开索引，确认现有简介和发布范围，保留来源链接。" }))[0];
    assert.equal(edited.status, "pending");
    assert.equal(edited.reviewed_revision, null);
    await assert.rejects(review(1, admin, "approve", {}, { content: true, rights: true }), /revision_conflict/);
    await assert.rejects(q("select production_publish_claim($1,2,$2)", [item.id, admin]), /review_required/);
    await review(2, admin, "edit", { line: "material" });
    await assert.rejects(review(3, admin, "approve", {}, { content: true, rights: true, policy: true }), /material_review_required/);
    await review(3, admin, "edit", { line: "knowledge" });
    await review(4, admin, "approve", {}, { content: true, rights: true });
    const claim = (await q("select * from production_publish_claim($1,4,$2)", [item.id, admin]))[0];
    assert.equal(claim.status, "publishing");
    assert.equal(claim.material_slug, "production-" + item.id);
    await assert.rejects(q("select production_publish_claim($1,4,$2)", [item.id, admin]), /publish_busy_or_unapproved/);
    await q("update production_settings set enabled=true,daily_requests=2,daily_ai_calls=1");
    assert.equal((await q("select production_reserve('ai') as ok"))[0].ok, true);
    assert.equal((await q("select production_reserve('ai') as ok"))[0].ok, false);
    assert.equal((await q("select production_reserve('request') as ok"))[0].ok, true);
    assert.equal((await q("select production_reserve('request') as ok"))[0].ok, true);
    assert.equal((await q("select production_reserve('request') as ok"))[0].ok, false);
    await q("select production_schedule()"); await q("select production_schedule()");
    assert.equal((await q("select count(*)::int as n from production_tasks"))[0].n, 2);
    const first = (await q("select * from production_claim()"))[0], second = (await q("select * from production_claim()"))[0];
    assert.notEqual(first.id, second.id);
    const publishRoot = fs.mkdtempSync(path.join(testRoot, "publish-test-"));
    try {
      process.chdir(publishRoot);
      const content = load("lib/content-units.ts");
      const service = load("lib/production/service.ts", {
        "../content-units": content, "../topics": { listTopics: async () => ["支部建设"] },
        "./db": {}, "./types": types, "./extract": extract
      });
      const adapter = {
        rpcOne: async (name, body) => {
          if (name !== "production_publish_claim") throw Error("Unexpected RPC");
          return (await q("select * from production_publish_claim($1,$2,$3)", [body.p_id, body.p_revision, body.p_actor]))[0];
        },
        update: async (table, filters, body) => {
          assert.equal(table, "production_candidates");
          const values = Object.values(body);
          const updates = Object.keys(body).map((key, i) => key + "=$" + (i + 1));
          const where = Object.entries(filters).map(([key, value]) => {
            assert(value.startsWith("eq.")); values.push(value.slice(3)); return key + "=$" + values.length;
          });
          return q("update " + table + " set " + updates.join(",") + " where " + where.join(" and ") + " returning *", values);
        },
        insert: async (table, body) => {
          assert.equal(table, "production_events");
          const keys = Object.keys(body);
          return q("insert into " + table + "(" + keys.join(",") + ") values(" + keys.map((_, i) => "$" + (i + 1)).join(",") + ") returning *", Object.values(body));
        }
      };
      const real = (await q("insert into production_candidates(source_id,url,title,summary,rights) values('12371','https://www.12371.cn/2022/09/19/ARTI1663585073541774.shtml','推进领导干部能上能下规定','此条为共产党员网公开规定的来源索引，提供原文入口；现行有效性待人工核验。','index_only') returning *"))[0];
      await assert.rejects(service.publishCandidate(adapter, real.id, 1, admin), /review_required/);
      await q("select production_review($1,1,$2,'approve','{}','{\"content\":true,\"rights\":true}')", [real.id, admin]);
      const published = await service.publishCandidate(adapter, real.id, 1, admin);
      const node = await content.getContentUnitBySlug(published.slug);
      assert(node);
      assert.equal(node.meta.isVip, false);
      assert.equal(node.files.length, 0);
      assert(node.policyBasis.includes(real.url));
      assert(node.policyBasis.includes("待人工核实"));
      const repeat = await service.publishCandidate(adapter, real.id, 1, admin);
      assert.equal(repeat.alreadyPublished, true);
      assert.equal((await content.listContentUnits()).length, 1);
      const saved = (await q("select * from production_candidates where id=$1", [real.id]))[0];
      await service.withdrawCandidate(adapter, saved, admin);
      assert.equal(await content.getContentUnitBySlug(published.slug), null);
      assert.equal((await q("select status from production_candidates where id=$1", [real.id]))[0].status, "deferred");
      console.log("PASS real-resource metadata in isolated DB: review, private draft, free index publication, repeat publication and withdrawal");
    } finally {
      process.chdir(previous);
      assert.equal(path.dirname(publishRoot), testRoot);
      fs.rmSync(publishRoot, { recursive: true, force: true });
    }
    await q("set role authenticated");
    await assert.rejects(q("select * from production_candidates"), /permission denied/);
    await assert.rejects(q("select * from production_claim()"), /permission denied/);
    await q("reset role");
    await db.exec(fs.readFileSync(path.join(root, "supabase/051_production_center.rollback.sql"), "utf8"));
    assert.equal((await q("select count(*)::int as n from profiles"))[0].n, 2);
    console.log("PASS migration/rollback, RLS, admin guard, human confirmations, revision invalidation, paid rights gate, publication claim, daily budget, schedule idempotency and task leases");
  } finally { await db.close(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });

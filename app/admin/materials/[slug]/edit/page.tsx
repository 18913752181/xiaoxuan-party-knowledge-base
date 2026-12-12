"use client";

import Link from "next/link";
import { Section } from "@/components/admin/MaterialEditSection";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Material } from "@/lib/types";
import { WorkClassificationFields } from "@/components/WorkClassificationFields";

type RelationMaterial = Pick<Material, "slug" | "id" | "title" | "topic" | "category">;

const statusOptions = [
  { value: "draft", label: "草稿" },
  { value: "published", label: "已发布" },
  { value: "hidden", label: "已隐藏" }
];

const knowledgeFields = [
  { key: "note", label: "小宣提醒" },
  { key: "policyBasis", label: "制度依据" },
  { key: "notices", label: "填写说明与注意事项" },
  { key: "faq", label: "常见问题" }
];

const networkFields = [
  { key: "previous", label: "上一步工作" },
  { key: "next", label: "下一步工作" }
];

const joinList = (items?: string[]) => (items || []).join("、");
const splitList = (value = "") => value.split(/[,，、\n]/).map((item) => item.trim()).filter(Boolean);
const titleFromFileName = (fileName = "") => fileName.replace(/\.(docx?|xlsx?|pdf|pptx?)$/i, "").trim();

export default function AdminMaterialEditPage() {
  const params = useParams<{ slug: string }>();
  const [material, setMaterial] = useState<Material | null>(null);
  const [topics, setTopics] = useState<string[]>([]);
  const [allMaterials, setAllMaterials] = useState<RelationMaterial[] | null>(null);
  const [relationsLoading, setRelationsLoading] = useState(false);
  const [relationsError, setRelationsError] = useState("");
  const [form, setForm] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File | null>(null);
  const [isVip, setIsVip] = useState(false);
  const [message, setMessage] = useState("正在读取资料...");
  const [saving, setSaving] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setMaterial(null);
    setMessage("正在读取资料...");
    fetch(`/api/admin/materials/${encodeURIComponent(params.slug)}?view=edit`, {
      cache: "no-store", signal: controller.signal
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "无法读取资料");
        return data as { material: Material; topics: string[] };
      })
      .then(({ material: row, topics }) => {
        if (controller.signal.aborted) return;
        setTopics(topics);
        setMaterial(row);
        setIsVip(Boolean(row.member_only));
        setForm({
          title: row.title || titleFromFileName(row.file_name),
          folderPath: row.folderPath || "",
          topic: row.topic || row.category || "",
          category: row.topic || row.category || "",
          stage: row.stage || "",
          tags: joinList(row.tags),
          summary: row.summary || row.description || "",
          status: row.status || "published",
          introduction: row.introduction || row.article || "",
          policyBasis: row.policyBasis || row.legal_basis || "",
          scenarios: row.scenarios || "",
          process: row.process || "",
          notices: row.notices || "",
          faq: row.faq || "",
          downloadNote: row.downloadNote || "",
          note: row.note || "",
          previous: joinList(row.relatedMap?.previous),
          next: joinList(row.relatedMap?.next),
          related: joinList(row.relatedMap?.related),
          recommended: joinList(row.relatedMap?.recommended),
          organizationLevels: joinList(row.organizationLevels),
          workSections: joinList(row.workSections),
          workItems: joinList(row.workItems)
        });
        setMessage("");
      })
      .catch((error) => {
        if (!controller.signal.aborted) setMessage(`读取失败：${error.message}`);
      });
    return () => controller.abort();
  }, [params.slug]);

  async function loadRelations() {
    if (allMaterials || relationsLoading) return;
    setRelationsLoading(true);
    setRelationsError("");
    try {
      const response = await fetch("/api/admin/materials?view=relations", { cache: "no-store" });
      if (!response.ok) throw new Error("关联资料读取失败，请重试。");
      setAllMaterials(await response.json());
    } catch {
      setRelationsError("关联资料读取失败，请重试。");
    } finally {
      setRelationsLoading(false);
    }
  }

  function setField(key: string, value: string) {
    setForm((current) => ({ ...current, [key]: value, ...(key === "topic" ? { category: value } : {}) }));
  }

  async function save() {
    setSaving(true);
    setUploadSuccess(false);
    setMessage("正在保存...");

    try {
      const body = new FormData();
      body.set("isVip", String(isVip));
      Object.entries(form).forEach(([key, value]) => body.append(key, value));
      body.append("seoTitle", form.title || "");
      body.append("seoDescription", form.summary || "");
      body.append("seoKeywords", form.tags || "");
      if (file) body.append("file", file);

      const response = await fetch(`/api/admin/materials/${encodeURIComponent(params.slug)}`, {
        method: "PUT",
        body
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "保存失败");

      setMaterial(data.material);
      setMessage(file ? "" : "保存成功，前台已更新。");
      if (file) {
        setUploadSuccess(true);
        window.requestAnimationFrame(() => window.scrollTo({ top: 0 }));
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  if (!material) {
    return (
      <main className="min-h-screen bg-[#f7f4ed] px-6 py-10 text-[#2f3732]">
        <p>{message}</p>
      </main>
    );
  }

  const topicOptions = Array.from(new Set([...topics, form.topic || material.topic || material.category].filter(Boolean)));

  return (
    <main className="min-h-screen bg-[#f7f4ed] px-6 py-10 text-[#2f3732]">
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/admin/materials" className="text-sm text-[#6f8f7e]">返回资料列表</Link>
          <Link href="/admin/topics" className="text-sm text-[#6f8f7e]">专题管理</Link>
          <Link href={`/materials/${material.slug || material.id}`} className="text-sm text-[#6f8f7e]">前台预览</Link>
        </div>
        <h1 className="mt-4 text-3xl font-semibold">编辑资料</h1>
        {uploadSuccess ? <p role="status" className="mt-4 text-sm font-medium text-[#486455]">附件已上传，资料已更新。</p> : null}
        <p className="mt-3 text-sm text-[#6d746f]">修改后保存到本地 content 文件夹，前台立即读取最新内容。</p>

        <Section title="上传文件">
          <div className="rounded-xl bg-[#f7f4ed] p-4 text-sm text-[#59635d]">
            <p>当前文件：{material.file_name || "暂无"}</p>
            <p className="mt-1">文件类型：{material.file_type || "未标注"}　文件大小：{material.file_size || "-"}</p>
          </div>
          <input
            type="file"
            accept=".doc,.docx,.xls,.xlsx,.pdf,.ppt,.pptx"
            onChange={(event) => {
              const selectedFile = event.target.files?.[0] || null;
              setFile(selectedFile);
              if (selectedFile) setField("title", titleFromFileName(selectedFile.name));
            }}
            className="mt-4 block w-full rounded-xl border border-[#ddd5c8] bg-[#fffdf8] px-4 py-3 text-sm"
          />
          <p className="mt-2 text-xs text-[#8b918d]">选择新文件后会自动带入文件名，标题仍可继续修改。</p>
        </Section>

        <Section title="资料基本信息">
          <div className="grid gap-4 md:grid-cols-2">
            <Input label="标题" value={form.title || ""} onChange={(value) => setField("title", value)} />
            <Select label="所属专题" value={form.topic || ""} options={topicOptions} onChange={(value) => setField("topic", value)} />
            <Input label="所属文件夹（用 / 分隔层级，留空移到根目录）" value={form.folderPath || ""} onChange={value => setField("folderPath", value)} />
            <Input label="所属阶段" value={form.stage || ""} onChange={(value) => setField("stage", value)} />
            <Select label="状态" value={form.status || "published"} options={statusOptions.map((item) => item.value)} labels={Object.fromEntries(statusOptions.map((item) => [item.value, item.label]))} onChange={(value) => setField("status", value)} />
          </div>
          <Input label="一句话简介" value={form.summary || ""} onChange={(value) => setField("summary", value)} />
          <label className="mt-4 flex w-fit items-center gap-2 text-sm text-[#59635d]">
            <input type="checkbox" checked={isVip} onChange={(event) => setIsVip(event.target.checked)} aria-describedby="member-material-note" />
            是否会员资料
          </label>
          <p id="member-material-note" className="mt-1 text-xs text-[#66706a]">用于资料分类，下载权限按资料库现行规则执行。</p>
        </Section>

        <Section title="工作分类关联">
          <WorkClassificationFields
            organizationLevels={form.organizationLevels || ""}
            workSections={form.workSections || ""}
            workItems={form.workItems || ""}
            onChange={setField}
          />
        </Section>

        <Section title="知识说明内容">
          {knowledgeFields.map((field) => (
            <div key={field.key}>
              <TextArea label={field.label} value={form[field.key] || ""} onChange={(value) => setField(field.key, value)} />
              {field.key === "policyBasis" ? (
                <p className="mt-2 text-xs leading-5 text-[#8b918d]">
                  每项制度单独一行。常用制度会自动链接；其他制度可填写“制度名称｜官方原文网址”。
                </p>
              ) : null}
            </div>
          ))}
        </Section>

        <Section title="知识网络">
          <p className="text-sm leading-6 text-[#6d746f]">按实际工作顺序关联上一步和下一步资料。未填写的关系不会在前台显示。</p>
          {!allMaterials ? (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button type="button" onClick={loadRelations} disabled={relationsLoading} className="rounded-full border border-[#ddd5c8] px-4 py-2 text-sm text-[#48524c] disabled:opacity-60">
                {relationsLoading ? "正在读取关联资料…" : "加载可关联资料"}
              </button>
              {relationsError ? <p role="status" className="text-sm text-[#a6404d]">{relationsError}</p> : null}
            </div>
          ) : null}
          <div className="mt-2 grid gap-4 md:grid-cols-2">
            {networkFields.map((field) => (
              <RelationPicker
                key={field.key}
                label={field.label}
                value={form[field.key] || ""}
                materials={allMaterials || []}
                ready={allMaterials !== null}
                currentSlug={material.slug || material.id}
                onChange={(value) => setField(field.key, value)}
              />
            ))}
          </div>
        </Section>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button type="button" onClick={save} disabled={saving} className="rounded-full bg-[#6f8f7e] px-6 py-3 text-sm font-medium text-white disabled:opacity-60">
            {saving ? "正在保存..." : "保存修改"}
          </button>
          {message ? <span className="text-sm text-[#6d746f]">{message}</span> : null}
        </div>
      </div>
    </main>
  );
}

function RelationPicker({ label, value, materials, ready, currentSlug, onChange }: {
  label: string;
  value: string;
  materials: RelationMaterial[];
  ready: boolean;
  currentSlug: string;
  onChange: (value: string) => void;
}) {
  const available = materials.filter((item) => (item.slug || item.id) !== currentSlug);
  const topicOptions = Array.from(new Set(available.map((item) => item.topic || item.category).filter(Boolean))).sort();
  const [topic, setTopic] = useState("");
  const [article, setArticle] = useState("");
  const selected = splitList(value);
  const articles = topic ? available.filter((item) => (item.topic || item.category) === topic) : [];
  const titleFor = (reference: string) => materials.find((item) => item.slug === reference || item.id === reference)?.title || reference;

  function addArticle() {
    if (!article || selected.includes(article)) return;
    onChange([...selected, article].join("、"));
    setArticle("");
  }

  function removeArticle(reference: string) {
    onChange(selected.filter((item) => item !== reference).join("、"));
  }

  return (
    <div className="mt-4 rounded-2xl border border-[#e4ded2] bg-[#fffdf8] p-4">
      <h3 className="text-sm font-semibold text-[#48524c]">{label}</h3>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <select value={topic} disabled={!ready} onChange={(event) => { setTopic(event.target.value); setArticle(""); }} className="w-full rounded-xl border border-[#ddd5c8] bg-white px-3 py-3 text-sm outline-none focus:border-[#7f9a8a]">
          <option value="">选择专题</option>
          {topicOptions.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select value={article} onChange={(event) => setArticle(event.target.value)} disabled={!topic} className="w-full rounded-xl border border-[#ddd5c8] bg-white px-3 py-3 text-sm outline-none disabled:text-[#a9aaa7]">
          <option value="">选择文章</option>
          {articles.map((item) => <option key={item.slug || item.id} value={item.slug || item.id}>{item.title}</option>)}
        </select>
      </div>
      <button type="button" onClick={addArticle} disabled={!article} className="mt-3 rounded-full bg-[#6f8f7e] px-4 py-2 text-xs font-medium text-white disabled:opacity-40">添加关联</button>
      {selected.length ? <ul className="mt-3 grid gap-2">
        {selected.map((reference) => <li key={reference} className="flex items-start justify-between gap-3 rounded-xl bg-white px-3 py-2 text-xs leading-5 text-[#59635d]"><span>{titleFor(reference)}</span><button type="button" onClick={() => removeArticle(reference)} className="shrink-0 text-[#a6404d]">移除</button></li>)}
      </ul> : <p className="mt-3 text-xs text-[#969b97]">暂未关联文章</p>}
    </div>
  );
}

function Input({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="mt-4 block text-sm font-medium text-[#48524c]">{label}<input value={value} onChange={(event) => onChange(event.target.value)} className="mt-2 w-full rounded-xl border border-[#ddd5c8] bg-[#fffdf8] px-4 py-3 text-sm outline-none focus:border-[#7f9a8a]" /></label>;
}

function Select({ label, value, options, onChange, labels }: { label: string; value: string; options: string[]; onChange: (value: string) => void; labels?: Record<string, string> }) {
  return <label className="mt-4 block text-sm font-medium text-[#48524c]">{label}<select value={value} onChange={(event) => onChange(event.target.value)} className="mt-2 w-full rounded-xl border border-[#ddd5c8] bg-[#fffdf8] px-4 py-3 text-sm outline-none focus:border-[#7f9a8a]">{options.map((item) => <option key={item} value={item}>{labels?.[item] || item}</option>)}</select></label>;
}

function TextArea({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="mt-4 block text-sm font-medium text-[#48524c]">{label}<textarea value={value} onChange={(event) => onChange(event.target.value)} className="mt-2 min-h-28 w-full resize-y rounded-xl border border-[#ddd5c8] bg-[#fffdf8] px-4 py-3 text-sm leading-7 outline-none focus:border-[#7f9a8a]" /></label>;
}

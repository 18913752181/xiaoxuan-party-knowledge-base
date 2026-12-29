"use client";

import LoadingCat from "@/components/LoadingCat";
import { useEffect } from "react";
import Link from "next/link";
import { useMaterialAccess } from "@/components/useMaterialAccess";
import { useAuth } from "@/contexts/AuthContext";
import { maskAccountEmail } from "@/lib/display";
import { ProfileAvatar } from "@/components/ProfileAvatar";

export default function MePage() {
  const { profile, loading } = useAuth();

  useEffect(() => {
    if (!loading) document.title = (profile ? "我的账户" : "登录") + " | 小宣资料库";
  }, [loading, profile]);

  const result = useMaterialAccess();
  const access = result?.access;
  const annual = access?.memberActive && access.planCode === "annual";
  const planName = access?.planCode === "monthly" ? "月卡会员"
    : access?.planCode === "quarterly" ? "季卡会员"
    : annual ? "年费会员" : "付费会员";

  if (loading) return <section className="py-20"><LoadingCat message="正在读取账号信息…" /></section>;

  if (!profile) {
    return (
      <section className="mx-auto max-w-5xl px-5 py-10 lg:px-8">
        <Link href="/login" className="block rounded-[2rem] border border-[#ebe5dc] bg-white p-8 shadow-sm transition hover:border-[#c9a2a6] hover:bg-[#fbfaf6]">
          <div className="flex items-center gap-4">
            <ProfileAvatar size={64} />
            <div>
              <h1 className="text-2xl font-semibold text-brand-ink">点我登录</h1>
              <p className="mt-2 text-sm text-neutral-500">登录后查看下载和收藏的文档。</p>
            </div>
          </div>
        </Link>

        <div className="mt-5 overflow-hidden rounded-[2rem] border border-[#ebe5dc] bg-white shadow-sm">
          <MenuItem href="/login" title="下载的文档" desc="登录后查看下载过的资料" />
          <MenuItem href="/login" title="收藏的文档" desc="登录后查看收藏的资料" />
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-5xl px-5 py-10 lg:px-8">
      <div className="rounded-[2rem] border border-[#ebe5dc] bg-white px-5 py-7 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center gap-4">
          <ProfileAvatar userId={profile.id} avatarKey={profile.avatar_key} avatarUrl={profile.avatar_url} size={64} />
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-2xl font-semibold text-brand-ink">{profile.nickname || "小宣用户"}</h1>
            <div className="mt-2 flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-neutral-500 sm:gap-x-3 sm:text-sm" aria-live="polite">
              {!access ? (
                result?.error ? <span>会员状态暂不可用</span> : (
                  <span className="sr-only" role="status" aria-label="正在读取会员状态" />
                )
              ) : access.memberActive ? (
                <>
                  <span className={annual
                    ? "inline-flex h-7 shrink-0 items-center rounded-[7px] border border-[#c5a978] bg-gradient-to-br from-[#252135] to-[#120e21] px-3 text-[13px] font-semibold tracking-[0.06em] text-[#f7dfb6]"
                    : "font-medium text-neutral-700"}>
                    {planName}
                  </span>
                  {profile.member_expires_at && <span>有效期至 {profile.member_expires_at}</span>}
                </>
              ) : (
                <span>普通会员 · {maskAccountEmail(profile.email) || "已登录"}</span>
              )}
            </div>
          </div>
        </div>
        {result?.error ? <p className="mt-4 text-sm text-brand-red">{result.error}</p> : null}
        {access && !access.canDownload ? (
          <Link href="/membership/payment" className="mt-4 inline-flex rounded-xl bg-[#fff4cf] px-4 py-2 text-sm font-medium text-[#6e5618]">开通资料库年卡</Link>
        ) : null}
      </div>

      <div className="mt-5 overflow-hidden rounded-[2rem] border border-[#ebe5dc] bg-white shadow-sm">
        <MenuItem href="/me/downloads" title="下载的文档" desc="查看下载过的模板和资料" />
        <MenuItem href="/me/favorites" title="收藏的文档" desc="查看收藏的常用资料" />
        <MenuItem href="/user" title="账号设置" desc="查看登录邮箱和账号状态" />
        {profile.is_admin ? <MenuItem href="/admin" title="管理后台" desc="录入和编辑资料" /> : null}
      </div>
    </section>
  );
}

function MenuItem({ href, title, desc }: { href: string; title: string; desc: string }) {
  return (
    <Link href={href} className="group flex items-center justify-between border-b border-[#f0ebe4] px-6 py-5 transition last:border-b-0 hover:bg-[#fbfaf6]">
      <span>
        <span className="block text-base font-semibold text-brand-ink transition group-hover:text-[#8d2f32]">{title}</span>
        <span className="mt-1 block text-sm text-neutral-500">{desc}</span>
      </span>
      <span className="text-xl text-neutral-400">›</span>
    </Link>
  );
}

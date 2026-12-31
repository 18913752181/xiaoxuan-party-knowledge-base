"use client";

import { useAuth } from "@/contexts/AuthContext";
import { ProfileAvatar } from "@/components/ProfileAvatar";
import LoadingCat from "@/components/LoadingCat";

export default function Confirmation({ target, avatar }: { target: string; avatar: string | null }) {
  const { profile, loading } = useAuth();
  if (loading) return <LoadingCat message="正在读取微信资料…" />;
  return (
    <section className="fixed inset-0 z-[100] overflow-y-auto bg-white px-6 py-16 text-center">
      <p className="text-lg font-medium">使用微信快捷登录</p>
      <h1 className="mt-6 text-2xl font-semibold">小宣资料库</h1>
      <div className="mt-10 flex flex-col items-center gap-3">
        {profile && <>
          <ProfileAvatar userId={profile.id} avatarUrl={avatar} size={88} />
          <p className="max-w-full break-words text-lg font-medium">{profile.nickname || "微信用户"}</p>
        </>}
        {!profile && <p className="text-sm text-neutral-500">暂时无法读取账号资料</p>}
      </div>
      <a href={target} className="mx-auto mt-9 flex h-12 max-w-xs items-center justify-center rounded-xl bg-[#07c160] font-semibold text-white">
        继续登录
      </a>
      {profile && <a href="/user" className="mt-5 inline-block text-sm text-[#536b89]">更换头像</a>}
    </section>
  );
}

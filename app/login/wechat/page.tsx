import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/server-auth";
import { wechatAvatarUrl, wechatLoginReturn } from "@/lib/wechat-profile";
import Confirmation from "./Confirmation";

export const metadata = { title: "微信快捷登录" };

export default async function WechatConfirmation({ searchParams }: { searchParams: { redirect?: string } }) {
  const target = wechatLoginReturn(searchParams.redirect);
  const session = await getServerSession();
  if (!session) redirect("/login?redirect=" + encodeURIComponent(target));
  const avatar = wechatAvatarUrl(session.user.app_metadata?.wechat_avatar_url);
  return <Confirmation target={target} avatar={avatar} />;
}

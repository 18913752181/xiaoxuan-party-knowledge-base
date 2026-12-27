import { Suspense } from "react";
import LoadingCat from "@/components/LoadingCat";
import LoginForm from "./LoginForm";

// 登录页改为动态渲染：静态页的 s-maxage=31536000 会让微信内置浏览器长期使用旧登录流程。
export const metadata = { title: "登录" };

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="py-20"><LoadingCat message="正在准备登录…" /></div>}>
      <LoginForm />
    </Suspense>
  );
}

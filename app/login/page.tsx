import { Suspense } from "react";
import LoginForm from "./LoginForm";

// 登录页改为动态渲染：静态页的 s-maxage=31536000 会让微信内置浏览器长期使用旧登录流程。
export const metadata = { title: "登录" };

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-5xl px-5 py-14 lg:px-8 text-center text-neutral-500">加载中...</div>}>
      <LoginForm />
    </Suspense>
  );
}

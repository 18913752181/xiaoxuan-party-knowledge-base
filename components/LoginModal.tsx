"use client";

import LoadingCat from "@/components/LoadingCat";
import { Suspense, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import LoginForm from "@/app/login/LoginForm";

export function openLoginModal() {
  window.dispatchEvent(new Event("open-login-modal"));
}

export default function LoginModal() {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [instance, setInstance] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const standalone = pathname === "/login" || pathname === "/terms" || pathname === "/privacy" || pathname === "/me" || pathname.startsWith("/me/");

  useEffect(() => {
    const show = () => {
      setInstance((value) => value + 1);
      setOpen(true);
    };
    const interceptLoginLinks = (event: MouseEvent) => {
      if (standalone || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname !== "/login") return;
      event.preventDefault();
      show();
    };
    window.addEventListener("open-login-modal", show);
    document.addEventListener("click", interceptLoginLinks, true);
    return () => {
      window.removeEventListener("open-login-modal", show);
      document.removeEventListener("click", interceptLoginLinks, true);
    };
  }, [standalone]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = "hidden";
    const frame = requestAnimationFrame(() => dialogRef.current?.querySelector<HTMLElement>("button")?.focus());
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
      previousFocus?.focus();
    };
  }, [open]);

  if (!open || standalone) return null;

  const currentPage = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  // 在个人页（我的/账号设置）登录成功后统一去“我的”页，其余页面登录后留在当前页继续操作。
  const onPersonalPage = /^\/(user|me)(\/|$)/.test(window.location.pathname);
  const returnAfterLogin = onPersonalPage ? "/me" : currentPage;
  const complete = () => {
    setOpen(false);
    if (onPersonalPage) router.push("/me");
    router.refresh();
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center overflow-y-auto bg-[#17201d]/45 p-3 backdrop-blur-[3px] sm:p-6"
      onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}
    >
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="登录小宣资料库" className="relative my-auto w-full max-w-[430px]">
        <button
          type="button"
          aria-label="关闭登录窗口"
          onClick={() => setOpen(false)}
          className="absolute right-3 top-3 z-20 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/90 text-2xl font-light leading-none text-neutral-500 shadow-sm transition hover:bg-brand-gray hover:text-brand-ink"
        >
          ×
        </button>
        <Suspense fallback={<div className="rounded-2xl bg-white px-6 py-12 shadow-2xl"><LoadingCat message="正在准备登录…" /></div>}>
          <LoginForm key={instance} modal redirectTo={returnAfterLogin} onSuccess={complete} />
        </Suspense>
      </div>
    </div>
  );
}

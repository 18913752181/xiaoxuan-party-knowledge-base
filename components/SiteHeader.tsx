"use client";

import styles from "./MobileNavigation.module.css";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ProfileAvatar } from "@/components/ProfileAvatar";

// Shared navigation stays in the library on account, login and membership pages.
const navItems = [
  { href: "/library", label: "首页" },
  { href: "/library/materials", label: "资料" },
  { href: "/library#submit-question", label: "提问" },
  { href: "/me", label: "我的" }
];

function navItemActive(href: string, pathname: string, hash: string) {
  if (href === "/library") return pathname === "/library" && hash !== "#submit-question";
  if (href === "/library/materials") return pathname === "/library/materials" || pathname.startsWith("/materials/") || pathname === "/membership/materials";
  if (href === "/library#submit-question") return (pathname === "/library" && hash === "#submit-question") || pathname.startsWith("/questions/");
  if (href === "/me") return pathname === "/me" || pathname.startsWith("/me/") || pathname === "/user" || pathname === "/login";
  return pathname === href;
}

export function SiteHeader() {
  const pathname = usePathname();
  const [hash, setHash] = useState("");
  const [sessionProfile, setSessionProfile] = useState<{ id: string; email: string; avatar_key?: string | null; avatar_url?: string | null } | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);

  useEffect(() => {
    const updateHash = () => setHash(window.location.hash);
    updateHash();
    window.addEventListener("hashchange", updateHash);
    return () => window.removeEventListener("hashchange", updateHash);
  }, [pathname]);

  // 感知登录状态：已登录用户显示账号入口而不是“登录”按钮。
  useEffect(() => {
    let cancelled = false;
    const loadSessionProfile = () => fetch("/api/auth/profile", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (cancelled) return;
        setSessionProfile(data?.profile || null);
        setSessionChecked(true);
      })
      .catch(() => {
        if (!cancelled) setSessionChecked(true);
      });
    loadSessionProfile();
    window.addEventListener("profile-avatar-updated", loadSessionProfile);
    return () => {
      cancelled = true;
      window.removeEventListener("profile-avatar-updated", loadSessionProfile);
    };
  }, [pathname]);

  const activeIndex = navItems.findIndex(item => navItemActive(item.href, pathname, hash));
  const [pressedIndex, setPressedIndex] = useState<number | null>(null);
  const mobileActiveIndex = pressedIndex ?? activeIndex;

  useEffect(() => {
    setPressedIndex(null);
  }, [pathname, hash]);

  return (
    <>
      <header className="sticky top-0 z-40 hidden border-b border-brand-line bg-white/92 backdrop-blur-xl lg:block">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 lg:px-8">
        <Link href="/library" className="shrink-0 text-lg font-semibold tracking-tight text-brand-ink" aria-label="小宣资料库首页">
          小宣资料库
        </Link>
        <nav className="hidden items-center gap-1 text-sm lg:flex" aria-label="主导航">
          {navItems.map((item) => {
            const active = navItemActive(item.href, pathname, hash);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`relative rounded-xl px-3 py-2 transition-[background-color,color,transform] duration-150 ${
                  active
                    ? "bg-[#fff1f2] font-semibold text-brand-red"
                    : "text-neutral-600 hover:bg-[#f1f3f5] hover:text-brand-red"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-2">
          {sessionChecked && sessionProfile ? (
            <Link
              href="/me"
              className="rounded-2xl p-0.5 transition-transform duration-150 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ink focus-visible:ring-offset-2 active:scale-[0.97]"
              title="我的"
              aria-label="进入我的页面"
            >
              <ProfileAvatar userId={sessionProfile.id} avatarKey={sessionProfile.avatar_key} avatarUrl={sessionProfile.avatar_url} size={38} />
            </Link>
          ) : (
            <Link href="/login" className="rounded-xl bg-brand-red px-4 py-2 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-brand-darkRed active:scale-[0.98]">登录</Link>
          )}
        </div>
        </div>
      </header>
      <nav className={styles.bar + " lg:hidden"} aria-label="移动端导航">
        <div className={styles.track}>
          <div
            aria-hidden="true"
            className={styles.lens}
            style={{ transform: `translateX(${Math.max(0, mobileActiveIndex) * 100}%)`, opacity: mobileActiveIndex < 0 ? 0 : 1 }}
          >
            <div key={mobileActiveIndex} className={styles.glass} />
          </div>
          {navItems.map((item, index) => (
            <MobileNavItem
              key={item.href}
              {...item}
              active={mobileActiveIndex === index}
              onPress={() => setPressedIndex(index)}
              onRelease={() => setPressedIndex(null)}
            />
          ))}
        </div>
      </nav>
    </>
  );
}

function MobileNavItem({ href, label, active, onPress, onRelease }: {
  href: string;
  label: string;
  active: boolean;
  onPress: () => void;
  onRelease: () => void;
}) {
  const props = {
    className: styles.item,
    "aria-current": active ? "page" as const : undefined,
    onPointerDown: onPress,
    onPointerCancel: onRelease,
    onPointerUp: onRelease,
    onPointerLeave: onRelease
  };
  const content = <><NavIcon label={label} active={active} /><span>{label}</span></>;
  if (href.includes("#")) {
    return (
      <a
        href={href}
        {...props}
        onClick={(event) => {
          const [basePath, targetId] = href.split("#");
          if (window.location.pathname !== basePath) return;

          const target = document.getElementById(targetId);
          if (!target) return;

          event.preventDefault();
          window.history.replaceState(null, "", href);
          window.dispatchEvent(new Event("hashchange"));
          target.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
        }}
      >
        {content}
      </a>
    );
  }

  return <Link href={href} {...props}>{content}</Link>;
}

function NavIcon({ label, active }: { label: string; active: boolean }) {
  const cutout = active ? "#fff" : "currentColor";
  return (
    <svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24"
      fill={active ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      {label === "首页" && <>
        <path d="M3.5 10.3 10.7 4a2 2 0 0 1 2.6 0l7.2 6.3v8.2a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" />
        <path d="M10 19v-5h4v5" stroke={cutout} />
      </>}
      {label === "资料" && <>
        <path d="M4 5.3A2.3 2.3 0 0 1 6.3 3H19v17.8H6.3A2.3 2.3 0 0 1 4 18.5Z" />
        <path d="M4.5 17.2c.5-.7 1.2-1 2-1H18M8 7.5h7M8 11h4" stroke={cutout} />
      </>}
      {label === "提问" && <>
        <path d="M21 11.5a9 8.4 0 0 1-12 8L4 21l.9-4.1A9 8.4 0 1 1 21 11.5Z" />
        <path d="M9.5 9a2.5 2.5 0 1 1 4 2c-1 .6-1.5 1-1.5 2M12 15.7v.1" stroke={cutout} />
      </>}
      {label === "我的" && <>
        <circle cx="12" cy="7.4" r="4.1" />
        <path d="M4 19.5a8 6.2 0 0 1 16 0c0 1.5-16 1.5-16 0Z" />
      </>}
    </svg>
  );
}

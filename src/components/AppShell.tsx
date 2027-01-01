"use client";

// App frame: top bar on wide screens, bottom bar on phones, and — on any
// profile page — a strip linking that profile's sections to each other.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { useI18n } from "@/lib/i18n";

const ICONS = {
  home: "M4 11.5 12 5l8 6.5V20h-5.5v-5h-5v5H4z",
  calendar: "M5 6h14v14H5zM5 10h14M9 3.5V7M15 3.5V7",
  add: "M12 5v14M5 12h14",
  match: "M9 17a5 5 0 1 1 0-10 5 5 0 0 1 0 10zM15 17a5 5 0 1 0 0-10",
  settings: "M4 8h9M17 8h3M4 16h3M11 16h9M15 5.5v5M9 13.5v5",
} as const;

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

const PROFILE_PATH = /^\/(kundli|guide|rashi|timing|transits|ask|calendar|journal)\/(\d+)/;

function ProfileNav({ section, id }: { section: string; id: number }) {
  const { t, lang } = useI18n();
  const name = useLiveQuery(() => db.profiles.get(id).then((p) => p?.name), [id]);
  const current = useRef<HTMLAnchorElement>(null);

  // Keep the current section visible in the phone's scrolling strip
  useEffect(() => {
    current.current?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [section]);

  const items = [
    { key: "kundli", label: t("kundli") },
    { key: "guide", label: lang === "hi" ? "दैनिक मार्गदर्शन" : "Daily guide" },
    { key: "rashi", label: t("rashiNav") },
    { key: "timing", label: t("timingNav") },
    { key: "transits", label: t("transits") },
    { key: "calendar", label: lang === "hi" ? "कैलेंडर" : "Calendar" },
    { key: "journal", label: lang === "hi" ? "डायरी" : "Journal" },
    { key: "ask", label: lang === "hi" ? "पूछें" : "Ask" },
  ];

  return (
    <nav
      aria-label={name ?? t("kundli")}
      className="no-print mb-6 flex items-center gap-3 border-b border-(--color-line)"
    >
      {name && (
        <span className="hidden max-w-40 shrink-0 truncate text-sm font-semibold sm:block">{name}</span>
      )}
      <div className="scroll-x flex">
        {items.map((it) => {
          const on = it.key === section;
          return (
            <Link
              key={it.key}
              ref={on ? current : undefined}
              href={`/${it.key}/${id}`}
              aria-current={on ? "page" : undefined}
              className={`-mb-px flex min-h-11 shrink-0 items-center border-b-2 px-3 text-sm transition-colors ${
                on
                  ? "accent-text border-(--accent) font-semibold"
                  : "border-transparent text-(--color-ink-soft) hover:text-(--color-ink)"
              }`}
            >
              {it.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { t, lang, setLang } = useI18n();
  const pathname = usePathname();
  const profile = PROFILE_PATH.exec(pathname);

  const nav: { href: string; label: string; icon: keyof typeof ICONS }[] = [
    { href: "/", label: lang === "hi" ? "आज" : "Today", icon: "home" },
    { href: "/calendar", label: t("calendarNav"), icon: "calendar" },
    { href: "/new", label: lang === "hi" ? "नई कुंडली" : "New", icon: "add" },
    { href: "/match", label: lang === "hi" ? "मिलान" : "Match", icon: "match" },
    { href: "/settings", label: t("settings"), icon: "settings" },
  ];

  return (
    <>
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-(--accent) px-4 py-2 text-(--on-accent) focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        {lang === "hi" ? "मुख्य सामग्री पर जाएँ" : "Skip to content"}
      </a>
      <div className="mx-auto min-h-screen max-w-6xl px-4 pb-28 md:pb-16">
        <header className="no-print flex items-center justify-between gap-3 py-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span
              aria-hidden
              className="flex h-9 w-9 items-center justify-center rounded-full bg-(--accent) text-lg text-(--on-accent)"
            >
              ॐ
            </span>
            <span className="font-display text-xl">{t("appName")}</span>
          </Link>
          <div className="flex items-center gap-1 text-sm">
            <nav aria-label={lang === "hi" ? "मुख्य" : "Main"} className="hidden items-center gap-1 md:flex">
              {nav.map((n) => {
                const on = pathname === n.href;
                return (
                  <Link
                    key={n.href}
                    href={n.href}
                    aria-current={on ? "page" : undefined}
                    className={`flex min-h-10 items-center rounded-lg px-3 transition-colors ${
                      on
                        ? "bg-(--color-surface-3) font-semibold"
                        : "text-(--color-ink-soft) hover:text-(--color-ink)"
                    }`}
                  >
                    {n.label}
                  </Link>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={() => setLang(lang === "en" ? "hi" : "en")}
              lang={lang === "en" ? "hi" : "en"}
              className="ml-1 min-h-10 rounded-lg border border-(--color-line) px-3 hover:border-(--accent)"
            >
              {lang === "en" ? "हिंदी" : "English"}
            </button>
          </div>
        </header>

        <main id="main">
          {profile && <ProfileNav section={profile[1]} id={Number(profile[2])} />}
          {children}
        </main>
      </div>

      <nav
        aria-label={lang === "hi" ? "मुख्य" : "Main"}
        className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-(--color-line) bg-(--color-surface-2) pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {nav.map((n) => {
          const on = pathname === n.href;
          return (
            <Link
              key={n.href}
              href={n.href}
              aria-current={on ? "page" : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs ${
                on ? "accent-text font-semibold" : "text-(--color-ink-soft)"
              }`}
            >
              <Icon name={n.icon} />
              {n.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}

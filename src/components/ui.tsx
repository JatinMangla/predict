"use client";

// Shared UI primitives. Pages compose these instead of re-styling controls.

import Link from "next/link";
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { useI18n } from "@/lib/i18n";

/** Page title row: display heading, one line of context, actions on the right */
export function PageHeader({
  title,
  sub,
  actions,
}: {
  title: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl leading-tight sm:text-3xl">{title}</h1>
        {sub && <p className="mt-1 text-sm text-(--color-ink-soft)">{sub}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-base font-semibold text-(--color-gold-soft)">{children}</h2>
      {aside}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-sm text-(--color-ink-soft)">
      <span
        aria-hidden
        className="h-4 w-4 animate-spin rounded-full border-2 border-(--color-line) border-t-(--accent)"
      />
      {label}
    </span>
  );
}

/** Loading placeholder that holds the page's shape instead of flashing text */
export function PageLoading() {
  const { t } = useI18n();
  return (
    <div role="status" aria-label={t("loading")} className="animate-pulse space-y-4">
      <div className="h-8 w-56 rounded-lg bg-(--color-surface-3)" />
      <div className="card h-40" />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="card h-52" />
        <div className="card h-52" />
      </div>
    </div>
  );
}

export function Notice({
  tone = "info",
  children,
  action,
}: {
  tone?: "info" | "error" | "good";
  children: ReactNode;
  action?: ReactNode;
}) {
  const cls =
    tone === "error"
      ? "border-red-500/40 bg-red-500/10"
      : tone === "good"
        ? "border-emerald-500/40 bg-emerald-500/10"
        : "border-(--color-line) bg-(--color-surface-3)";
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${cls}`}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}

/** Used when a profile id does not resolve */
export function ProfileMissing({ message }: { message?: string | null }) {
  const { t, lang } = useI18n();
  return (
    <div className="card mx-auto max-w-md p-8 text-center">
      <p>
        {message ?? (lang === "hi" ? "यह कुंडली इस डिवाइस पर नहीं मिली।" : "This kundli isn't saved on this device.")}
      </p>
      <Link href="/" className="btn mt-5">
        {t("dashboard")}
      </Link>
    </div>
  );
}

export interface Option<T extends string> {
  value: T;
  label: ReactNode;
}

function arrowMove(e: KeyboardEvent<HTMLElement>, count: number, index: number): number | null {
  if (e.key === "ArrowRight" || e.key === "ArrowDown") return (index + 1) % count;
  if (e.key === "ArrowLeft" || e.key === "ArrowUp") return (index - 1 + count) % count;
  if (e.key === "Home") return 0;
  if (e.key === "End") return count - 1;
  return null;
}

/** Single choice between a few options (period, chart style, language …) */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: Option<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-(--color-line) bg-(--color-surface) p-1"
    >
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on || (i === 0 && !options.some((x) => x.value === value)) ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              const n = arrowMove(e, options.length, i);
              if (n === null) return;
              e.preventDefault();
              onChange(options[n].value);
              refs.current[n]?.focus();
            }}
            className={`min-h-11 rounded-lg px-3 text-sm transition-colors ${
              on ? "bg-(--accent) font-medium text-(--on-accent)" : "text-(--color-ink-soft) hover:text-(--color-ink)"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Tab strip; pair each panel with id `panel-<value>` */
export function Tabs<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: Option<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const index = options.findIndex((o) => o.value === value);
  // Bring the open tab into view in the phone's scrolling strip. Scrolls the
  // strip only: scrollIntoView would move the page as well.
  useEffect(() => {
    const tab = refs.current[index];
    const strip = tab?.parentElement;
    if (tab && strip) strip.scrollLeft = tab.offsetLeft - strip.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2;
  }, [index]);
  return (
    <div role="tablist" aria-label={label} className="scroll-x no-print mb-5 flex border-b border-(--color-line)">
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${o.value}`}
            aria-selected={on}
            aria-controls={`panel-${o.value}`}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              const n = arrowMove(e, options.length, i);
              if (n === null) return;
              e.preventDefault();
              onChange(options[n].value);
              refs.current[n]?.focus();
            }}
            className={`-mb-px min-h-11 shrink-0 border-b-2 px-4 text-sm transition-colors ${
              on
                ? "accent-text border-(--accent) font-semibold"
                : "border-transparent text-(--color-ink-soft) hover:text-(--color-ink)"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

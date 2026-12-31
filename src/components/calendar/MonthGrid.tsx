"use client";

// The month as an ARIA grid: one tab stop, arrow keys move between days (and
// across months), Enter or Space opens the day. Cells show the date, the Moon
// and one marker; festival names appear only where there is room.

import { useEffect, useRef, type KeyboardEvent } from "react";
import { MoonPhase } from "@/components/MoonPhase";
import type { CalendarDayInfo } from "@/lib/astro/hinduCalendar";
import { useI18n } from "@/lib/i18n";
import { tithiName } from "@/lib/format";
import { fmtYmd, shiftDays, type Ymd } from "./dates";
import { QualityMark, qualityLabel, type Quality } from "./QualityMark";

const WEEKDAYS = {
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  hi: ["रवि", "सोम", "मंगल", "बुध", "गुरु", "शुक्र", "शनि"],
};

export function specialDay(d: CalendarDayInfo, lang: "en" | "hi"): string | null {
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  if (d.isPurnima) return L("Purnima", "पूर्णिमा");
  if (d.isAmavasya) return L("Amavasya", "अमावस्या");
  if (d.isEkadashi) return L("Ekadashi", "एकादशी");
  if (d.sankrantiSign !== undefined) return L("Sankranti", "संक्रांति");
  return null;
}

/** "Gudi Padwa · Chaitra Navratri begins" → "Gudi Padwa" */
const shortName = (s: string) => s.split(" · ")[0].split(" (")[0];

export function MonthGrid({
  year,
  month,
  days,
  today,
  selected,
  cursor,
  qualities,
  onSelect,
  onMove,
}: {
  year: number;
  month: number;
  days: CalendarDayInfo[];
  today: Ymd;
  selected: number;
  /** the day holding the grid's tab stop */
  cursor: number;
  /** personal calendar only, one per day */
  qualities?: Quality[];
  onSelect: (day: number) => void;
  onMove: (to: Ymd) => void;
}) {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const wantFocus = useRef(false);

  useEffect(() => {
    if (!wantFocus.current) return;
    wantFocus.current = false;
    refs.current[cursor]?.focus();
  }, [year, month, cursor]);

  const lead = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const cells: (CalendarDayInfo | null)[] = [...Array<null>(lead).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));

  const onKeyDown = (e: KeyboardEvent, day: number) => {
    const weekday = (lead + day - 1) % 7;
    let to: Ymd | null = null;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday }[e.key];
    if (step !== undefined) to = shiftDays({ year, month, day }, step);
    else if (e.key === "PageUp" || e.key === "PageDown") {
      const m = shiftDays({ year, month: month + (e.key === "PageUp" ? -1 : 1), day: 1 }, 0);
      const last = new Date(Date.UTC(m.year, m.month + 1, 0)).getUTCDate();
      to = { ...m, day: Math.min(day, last) };
    }
    if (!to) return;
    e.preventDefault();
    wantFocus.current = true;
    onMove(to);
  };

  return (
    <div role="grid" aria-label={fmtYmd({ year, month, day: 1 }, lang, { month: "long", year: "numeric" })}>
      <div role="row" className="grid grid-cols-7 gap-0.5 sm:gap-1">
        {WEEKDAYS[lang].map((w) => (
          <div key={w} role="columnheader" className="py-1 text-center text-xs text-(--color-ink-soft)">
            {w}
          </div>
        ))}
      </div>
      {weeks.map((week, wi) => (
        <div key={wi} role="row" className="mt-0.5 grid grid-cols-7 gap-0.5 sm:mt-1 sm:gap-1">
          {week.map((d, i) => {
            if (!d) return <div key={i} role="gridcell" />;
            const isToday = today.year === year && today.month === month && today.day === d.day;
            const isSelected = selected === d.day;
            const q = qualities?.[d.day - 1];
            const festival = d.festivals[0] && (lang === "hi" ? d.festivals[0].hi : d.festivals[0].en);
            const special = specialDay(d, lang);
            const label = [
              fmtYmd({ year, month, day: d.day }, lang, { day: "numeric", month: "long" }),
              isToday && L("today", "आज"),
              tithiName(d.tithi, lang),
              q !== undefined && qualityLabel(q, lang),
              ...d.festivals.map((f) => (lang === "hi" ? f.hi : f.en)),
              !festival && special,
            ]
              .filter(Boolean)
              .join(", ");
            return (
              <div key={i} role="gridcell" aria-selected={isSelected} className="min-w-0">
                <button
                  type="button"
                  ref={(el) => {
                    refs.current[d.day] = el;
                  }}
                  tabIndex={cursor === d.day ? 0 : -1}
                  aria-label={label}
                  aria-current={isToday ? "date" : undefined}
                  onClick={() => onSelect(d.day)}
                  onKeyDown={(e) => onKeyDown(e, d.day)}
                  className={`flex h-full min-h-18 w-full flex-col items-center gap-1 rounded-lg border p-1 sm:min-h-24 ${
                    isSelected
                      ? "accent-border accent-bg"
                      : "border-(--color-line) bg-(--color-surface-2) hover:border-(--accent)"
                  }`}
                >
                  <span
                    className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-sm font-semibold tabular-nums ${
                      isToday ? "bg-(--accent) text-(--on-accent)" : ""
                    }`}
                  >
                    {d.day}
                  </span>
                  <span aria-hidden>
                    <MoonPhase elongation={d.elongation} size={20} />
                  </span>
                  {q !== undefined ? (
                    <QualityMark quality={q} />
                  ) : festival ? (
                    <span aria-hidden className="h-2 w-2 rotate-45 bg-(--accent) sm:hidden" />
                  ) : special ? (
                    <span aria-hidden className="h-2 w-2 rounded-full border-2 border-(--color-ink-soft) sm:hidden" />
                  ) : null}
                  {(festival || special) && (
                    <span
                      className={`line-clamp-2 hidden w-full text-center text-xs leading-tight break-words sm:block ${
                        festival ? "accent-text" : "text-(--color-ink-soft)"
                      }`}
                    >
                      {festival ? shortName(festival) : special}
                    </span>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

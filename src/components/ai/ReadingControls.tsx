"use client";

import { CATEGORIES } from "@/lib/interpret/categories";
import { useI18n } from "@/lib/i18n";
import { fmtDate } from "@/lib/format";
import { Segmented } from "@/components/ui";
import { addDays, isIsoDate, isoDate } from "./dates";
import { PERIODS, type ReadingChoice } from "./useReadingChoice";
import { useL } from "./useL";

export function ReadingControls({ choice, areaLabel }: { choice: ReadingChoice; areaLabel: string }) {
  const { t, lang } = useI18n();
  const L = useL();
  const { category, period, date, weekMs, setQuery } = choice;
  const moveWeek = (days: number) => setQuery({ week: isoDate(new Date(addDays(weekMs, days))) });

  return (
    <div className="no-print space-y-3">
      <label className="block">
        <span className="mb-1 block text-xs text-(--color-ink-soft)">{areaLabel}</span>
        <select className="field" value={category.key} onChange={(e) => setQuery({ area: e.target.value })}>
          {CATEGORIES.map((c) => (
            <option key={c.key} value={c.key}>
              {lang === "hi" ? c.label.hi : c.label.en}
            </option>
          ))}
        </select>
      </label>

      <div className="flex flex-wrap items-center gap-2 [&_button]:min-h-11">
        <Segmented
          label={L("Period", "अवधि")}
          value={period}
          onChange={(p) => setQuery({ period: p })}
          options={PERIODS.map((p) => ({ value: p, label: t(p) }))}
        />
        {period === "daily" && (
          <input
            type="date"
            aria-label={L("Date", "तिथि")}
            value={date}
            onChange={(e) => {
              if (isIsoDate(e.target.value)) setQuery({ date: e.target.value });
            }}
            className="field w-auto!"
          />
        )}
        {period === "weekly" && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn min-h-11! min-w-11" onClick={() => moveWeek(-7)} aria-label={L("Previous week", "पिछला सप्ताह")}>
              ←
            </button>
            <span className="text-sm">
              {fmtDate(weekMs, lang)} – {fmtDate(addDays(weekMs, 6), lang)}
            </span>
            <button type="button" className="btn min-h-11! min-w-11" onClick={() => moveWeek(7)} aria-label={L("Next week", "अगला सप्ताह")}>
              →
            </button>
            <button type="button" className="btn min-h-11!" onClick={() => setQuery({ week: null })}>
              {L("This week", "यह सप्ताह")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

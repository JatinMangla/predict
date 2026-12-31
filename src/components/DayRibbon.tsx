"use client";

// The Vedic day drawn to scale: eight choghadiyas from sunrise to sunset and
// eight from sunset to the next sunrise, with the present moment marked and
// the current slot counted down. Rahu Kaal sits under the slot it occupies.

import { useMemo } from "react";
import { CHOGHADIYA, choghadiya, slotAt, type TimeSlot } from "@/lib/astro/advanced";
import { dayTimings, type CalendarDayInfo } from "@/lib/astro/hinduCalendar";
import { useI18n } from "@/lib/i18n";

const TONE = {
  good: "bg-emerald-500/20 text-emerald-300",
  neutral: "bg-(--color-surface-3) text-(--color-ink)",
  bad: "bg-red-500/15 text-red-300",
} as const;

export interface VedicDay {
  sunrise: number;
  sunset: number;
  nextSunrise: number;
  weekday: number;
}

export function DayRibbon({
  day,
  now,
  timezone,
  showWindows = true,
}: {
  day: VedicDay;
  now: number;
  timezone?: string;
  /** false where the page already lists Rahu Kaal and Abhijit */
  showWindows?: boolean;
}) {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);

  const { slots, rahu, abhijit } = useMemo(() => {
    const tm = dayTimings({
      sunriseMs: day.sunrise,
      sunsetMs: day.sunset,
      weekday: day.weekday,
    } as CalendarDayInfo);
    return {
      slots: choghadiya(day.sunrise, day.sunset, day.nextSunrise, day.weekday),
      rahu: tm.rahuKaal,
      abhijit: tm.abhijit,
    };
  }, [day]);

  const fmt = useMemo(() => {
    const f = new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: timezone || undefined,
    });
    return (ms: number) => f.format(ms);
  }, [lang, timezone]);

  const cur = slotAt(slots, now);
  const info = cur && CHOGHADIYA[cur.lord];
  const left = cur ? Math.max(1, Math.round((cur.end - now) / 60000)) : 0;
  const inRahu = rahu && now >= rahu[0] && now < rahu[1];
  const nextGood = slots.find((s) => s.start > now && CHOGHADIYA[s.lord].quality === "good");
  const quality = {
    good: L("good for new work", "नए कार्य के लिए शुभ"),
    neutral: L("fine for travel and routine", "यात्रा और सामान्य कार्य के लिए ठीक"),
    bad: L("avoid starting anything important", "महत्वपूर्ण कार्य आरंभ न करें"),
  };

  const row = (label: string, list: TimeSlot[], start: number, end: number) => (
    <div>
      <p className="mb-1 flex justify-between text-xs text-(--color-ink-soft)">
        <span>{label}</span>
        <span className="tabular-nums">
          {fmt(start)} – {fmt(end)}
        </span>
      </p>
      <ol className="relative grid grid-cols-8 gap-0.5">
        {list.map((s) => {
          const c = CHOGHADIYA[s.lord];
          const on = s === cur;
          const hasRahu = rahu && s.start < rahu[1] - 1000 && s.end > rahu[0] + 1000;
          return (
            <li
              key={s.start}
              aria-current={on ? "time" : undefined}
              title={`${lang === "hi" ? c.hi : c.en} · ${fmt(s.start)} – ${fmt(s.end)}`}
              className={`flex h-14 flex-col items-center justify-center overflow-hidden rounded-md text-center text-[11px] leading-tight sm:text-sm ${TONE[c.quality]} ${
                on ? "outline-2 -outline-offset-2 outline-(--accent)" : s.end <= now ? "opacity-55" : ""
              }`}
            >
              <span className="font-semibold">{lang === "hi" ? c.hi : c.en}</span>
              {hasRahu && <span className="text-[10px] text-red-300 sm:text-xs">{L("Rahu", "राहु")}</span>}
            </li>
          );
        })}
        {now >= start && now < end && (
          <li
            aria-hidden
            className="absolute -bottom-1 -top-1 w-0.5 rounded bg-(--accent)"
            style={{ left: `${((now - start) / (end - start)) * 100}%` }}
          />
        )}
      </ol>
    </div>
  );

  return (
    <div>
      {cur && info && (
        <div className="mb-4">
          <p className="text-lg">
            <span
              className={`font-semibold ${
                inRahu || info.quality === "bad"
                  ? "text-red-300"
                  : info.quality === "good"
                    ? "text-emerald-300"
                    : ""
              }`}
            >
              {inRahu ? L("Rahu Kaal", "राहु काल") : lang === "hi" ? info.hi : info.en}
            </span>{" "}
            — {inRahu ? quality.bad : quality[info.quality]}
          </p>
          <p className="text-sm text-(--color-ink-soft)">
            {inRahu
              ? L(`Until ${fmt(rahu[1])}`, `${fmt(rahu[1])} तक`)
              : L(`Until ${fmt(cur.end)}, ${left} min left`, `${fmt(cur.end)} तक, ${left} मिनट शेष`)}
            {nextGood &&
              (inRahu || info.quality !== "good") &&
              L(`. Next good slot starts ${fmt(nextGood.start)}`, `। अगला शुभ समय ${fmt(nextGood.start)} से`)}
          </p>
        </div>
      )}
      <div className="space-y-3">
        {row(L("Day", "दिन"), slots.slice(0, 8), day.sunrise, day.sunset)}
        {row(L("Night", "रात"), slots.slice(8), day.sunset, day.nextSunrise)}
      </div>
      {showWindows && <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm tabular-nums">
        {rahu && (
          <span className="text-red-300">
            {L("Rahu Kaal", "राहु काल")} {fmt(rahu[0])} – {fmt(rahu[1])}
          </span>
        )}
        {abhijit && (
          <span className="text-emerald-300">
            {L("Abhijit", "अभिजित")} {fmt(abhijit[0])} – {fmt(abhijit[1])}
          </span>
        )}
      </p>}
    </div>
  );
}

"use client";

// "What to do and avoid" for the selected day: the clear hours with what each
// suits, the hours to keep free, and the AI's personal plan built on them.

import dynamic from "next/dynamic";
import { useMemo } from "react";
import { Spinner } from "@/components/ui";
import { CHOGHADIYA } from "@/lib/astro/advanced";
import { CHOGHADIYA_ADVICE, dayPlan, type AvoidWindow } from "@/lib/astro/dayPlan";
import type { CalendarDayInfo } from "@/lib/astro/hinduCalendar";
import { fmtTime } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { Place } from "@/lib/place";
import type { Ymd } from "./dates";

const DayAiPlan = dynamic(() => import("./DayAiPlan").then((m) => m.DayAiPlan), {
  ssr: false,
  loading: () => <Spinner />,
});

const H3 = "mb-2 text-base font-semibold text-(--color-gold-soft)";

export function DayGuide({
  date,
  info,
  place,
  nextSunrise,
  now,
  profileId,
}: {
  date: Ymd;
  info: CalendarDayInfo;
  place: Place;
  nextSunrise: number;
  now: number;
  /** the personal calendar's profile; the general one lets the user choose */
  profileId?: number;
}) {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const plan = useMemo(() => dayPlan(info, nextSunrise), [info, nextSunrise]);
  if (!plan) return null;

  const span = (w: { start: number; end: number }) =>
    `${fmtTime(w.start, lang, place.timezone)} – ${fmtTime(w.end, lang, place.timezone)}`;
  const running = (w: { start: number; end: number }) => now >= w.start && now < w.end;
  const why = (a: AvoidWindow) =>
    a.why === "rahu"
      ? { name: L("Rahu Kaal", "राहु काल"), text: L("New starts, signing, travel, big payments", "नई शुरुआत, हस्ताक्षर, यात्रा, बड़ा भुगतान") }
      : a.lord && { name: CHOGHADIYA[a.lord][lang], text: CHOGHADIYA_ADVICE[a.lord].avoid[lang] };
  // Yamaganda and Gulika are in the timings below; here, the ones to plan around
  const avoid = plan.avoid.filter((a) => a.why === "rahu" || a.why === "choghadiya");

  const row = (key: string, w: { start: number; end: number }, name: string, text: string, tone: string) => (
    <li key={key} className={`py-2 ${running(w) ? "accent-bg -mx-2 rounded-lg px-2" : ""}`}>
      <p className="flex flex-wrap justify-between gap-x-3">
        <span className={`font-semibold ${tone}`}>
          {name}
          {running(w) && <span className="font-normal text-(--color-ink)"> · {L("now", "अभी")}</span>}
        </span>
        <span className="tabular-nums">{span(w)}</span>
      </p>
      <p>{text}</p>
    </li>
  );

  return (
    <section>
      <h3 className={H3}>{L("What to do and avoid", "क्या करें, क्या न करें")}</h3>

      <h4 className="text-sm font-semibold">{L("Good hours", "शुभ समय")}</h4>
      <ul className="divide-y divide-(--color-line) text-sm">
        {plan.good.map((w) =>
          row(String(w.start), w, CHOGHADIYA[w.lord][lang], CHOGHADIYA_ADVICE[w.lord].do[lang], "text-(--color-good)")
        )}
      </ul>

      <details className="mt-1">
        <summary className="min-h-11 text-sm font-semibold">{L("Hours to avoid", "वर्जित समय")}</summary>
        <ul className="divide-y divide-(--color-line) text-sm">
          {avoid.map((a) => {
            const w = why(a);
            return w && row(`${a.why}${a.start}`, a, w.name, w.text, "text-(--color-caution)");
          })}
        </ul>
      </details>

      <DayAiPlan date={date} info={info} place={place} plan={plan} profileId={profileId} />
    </section>
  );
}

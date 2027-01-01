"use client";

// The day's hours with what each is good or bad for: clear choghadiyas,
// stretches to keep important work out of, and all 24 horas.

import { useMemo, useState } from "react";
import { SectionTitle, Segmented } from "@/components/ui";
import { CHOGHADIYA, horas } from "@/lib/astro/advanced";
import { CHOGHADIYA_ADVICE, HORA_ADVICE, type AvoidWindow, type DayPlan } from "@/lib/astro/dayPlan";
import type { CalendarDayInfo } from "@/lib/astro/hinduCalendar";
import { fmtTime, planetName } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

interface Span {
  start: number;
  end: number;
}

function useSpan(timezone: string) {
  const { lang } = useI18n();
  return (w: Span) => `${fmtTime(w.start, lang, timezone)} – ${fmtTime(w.end, lang, timezone)}`;
}

function Row({ w, now, name, text, tone, time }: { w: Span; now: number; name: string; text: string; tone: string; time: string }) {
  const { lang } = useI18n();
  const running = now >= w.start && now < w.end;
  return (
    <li aria-current={running ? "time" : undefined} className={`py-2.5 ${running ? "accent-bg -mx-2 rounded-lg px-2" : ""}`}>
      <p className="flex flex-wrap justify-between gap-x-3">
        <span className={`font-semibold ${tone}`}>
          {name}
          {running && <span className="font-normal text-(--color-ink)"> · {lang === "hi" ? "अभी" : "now"}</span>}
        </span>
        <span className="tabular-nums">{time}</span>
      </p>
      <p>{text}</p>
    </li>
  );
}

export function GuideHours({ plan, now, timezone }: { plan: DayPlan; now: number; timezone: string }) {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const span = useSpan(timezone);

  const why = (a: AvoidWindow): { name: string; text: string } => {
    if (a.lord) return { name: CHOGHADIYA[a.lord][lang], text: CHOGHADIYA_ADVICE[a.lord].avoid[lang] };
    if (a.why === "rahu") {
      return {
        name: L("Rahu Kaal", "राहु काल"),
        text: L("New starts, signing, travel, big payments", "नई शुरुआत, हस्ताक्षर, यात्रा, बड़ा भुगतान"),
      };
    }
    return a.why === "yamaganda"
      ? { name: L("Yamaganda", "यमगंड"), text: L("Journeys and new ventures", "यात्रा और नए उद्यम") }
      : { name: L("Gulika Kaal", "गुलिक काल"), text: L("Anything you would not want to repeat", "ऐसा कार्य जिसे दोहराना न चाहें") };
  };

  return (
    <div className="grid items-start gap-5 md:grid-cols-2">
      <section className="card p-4 sm:p-5">
        <SectionTitle>{L("What to do, and when", "क्या करें, और कब")}</SectionTitle>
        <ul className="divide-y divide-(--color-line) text-sm">
          {plan.good.map((w) => (
            <Row
              key={w.start}
              w={w}
              now={now}
              name={CHOGHADIYA[w.lord][lang]}
              text={CHOGHADIYA_ADVICE[w.lord].do[lang]}
              tone="text-(--color-good)"
              time={span(w)}
            />
          ))}
        </ul>
      </section>
      <section className="card p-4 sm:p-5">
        <SectionTitle>{L("What not to do, and when", "क्या न करें, और कब")}</SectionTitle>
        <ul className="divide-y divide-(--color-line) text-sm">
          {plan.avoid.map((a) => {
            const { name, text } = why(a);
            return (
              <Row key={`${a.why}${a.start}`} w={a} now={now} name={name} text={text} tone="text-(--color-caution)" time={span(a)} />
            );
          })}
        </ul>
      </section>
    </div>
  );
}

export function HoraGuide({
  info,
  nextSunrise,
  now,
  timezone,
}: {
  info: CalendarDayInfo;
  nextSunrise: number;
  now: number;
  timezone: string;
}) {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const span = useSpan(timezone);
  const all = useMemo(
    () =>
      info.sunriseMs === undefined || info.sunsetMs === undefined
        ? []
        : horas(info.sunriseMs, info.sunsetMs, nextSunrise, info.weekday),
    [info, nextSunrise]
  );
  const [part, setPart] = useState<"day" | "night">(() =>
    info.sunsetMs !== undefined && now >= info.sunsetMs && now < nextSunrise ? "night" : "day"
  );

  return (
    <section className="card p-4 sm:p-5">
      <SectionTitle
        aside={
          <Segmented
            label={L("Part of the day", "दिन का भाग")}
            value={part}
            onChange={setPart}
            options={[
              { value: "day", label: L("Day", "दिन") },
              { value: "night", label: L("Night", "रात") },
            ]}
          />
        }
      >
        {L("Hora: hour by hour", "होरा: घंटे के अनुसार")}
      </SectionTitle>
      <ol className="grid gap-x-8 text-sm md:grid-cols-2">
        {all
          .filter((h) => h.night === (part === "night"))
          .map((h) => {
            const running = now >= h.start && now < h.end;
            return (
              <li
                key={h.start}
                aria-current={running ? "time" : undefined}
                className={`border-t border-(--color-line) py-2.5 ${running ? "accent-bg -mx-2 rounded-lg px-2" : ""}`}
              >
                <p className="flex flex-wrap justify-between gap-x-3">
                  <span className="font-semibold">
                    {planetName(h.lord, lang)}
                    {running && <span className="font-normal"> · {L("now", "अभी")}</span>}
                  </span>
                  <span className="tabular-nums">{span(h)}</span>
                </p>
                <p>
                  <span className="text-(--color-good)">{L("Do", "करें")}:</span> {HORA_ADVICE[h.lord].do[lang]}
                </p>
                <p>
                  <span className="text-(--color-caution)">{L("Avoid", "न करें")}:</span> {HORA_ADVICE[h.lord].avoid[lang]}
                </p>
              </li>
            );
          })}
      </ol>
    </section>
  );
}

"use client";

// One day's windows at a place: Abhijit, Rahu Kaal, Yamaganda and Gulika
// from the sunrise–sunset octants, the choghadiya ribbon, and the horas.
// Sections only, no card of its own: it sits inside the day panel.

import { DayRibbon } from "@/components/DayRibbon";
import { dayTimings, type CalendarDayInfo } from "@/lib/astro/hinduCalendar";
import { horas, slotAt } from "@/lib/astro/advanced";
import { HORA_ADVICE } from "@/lib/astro/dayPlan";
import { useI18n } from "@/lib/i18n";
import { fmtTime, planetName } from "@/lib/format";

export function DayTimingsCard({
  day,
  nextSunrise,
  now,
  timezone,
}: {
  day: CalendarDayInfo;
  /** the following day's real sunrise */
  nextSunrise: number;
  now: number;
  timezone: string;
}) {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const tm = dayTimings(day);
  if (!tm.rahuKaal || day.sunriseMs === undefined || day.sunsetMs === undefined) {
    return (
      <p className="text-sm text-(--color-ink-soft)">
        {L(
          "The Sun does not rise and set on this day here, so there are no day timings.",
          "इस दिन यहाँ सूर्योदय-सूर्यास्त नहीं होता, इसलिए दिन के मुहूर्त नहीं हैं।"
        )}
      </p>
    );
  }

  const span = (w?: [number, number] | null) =>
    w ? `${fmtTime(w[0], lang, timezone)} – ${fmtTime(w[1], lang, timezone)}` : "—";
  const rows = [
    {
      label: L("Abhijit (good)", "अभिजित (शुभ)"),
      value: tm.abhijit === null ? L("Not used on Wednesday", "बुधवार को मान्य नहीं") : span(tm.abhijit),
      cls: "text-(--color-good)",
    },
    { label: L("Rahu Kaal (avoid)", "राहु काल (वर्जित)"), value: span(tm.rahuKaal), cls: "text-(--color-caution)" },
    { label: L("Yamaganda (avoid)", "यमगंड (वर्जित)"), value: span(tm.yamaganda), cls: "text-(--color-caution)" },
    { label: L("Gulika (avoid)", "गुलिक (वर्जित)"), value: span(tm.gulika), cls: "text-(--color-caution)" },
  ];
  const hora = horas(day.sunriseMs, day.sunsetMs, nextSunrise, day.weekday);
  const current = slotAt(hora, now);

  return (
    <>
      <section>
        <h3 className="mb-2 text-base font-semibold text-(--color-gold-soft)">{L("Timings", "मुहूर्त")}</h3>
        <dl className="space-y-1 text-sm">
          {rows.map((r) => (
            <div key={r.label} className="flex flex-wrap justify-between gap-x-3">
              <dt className={r.cls}>{r.label}</dt>
              <dd className="tabular-nums">{r.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section>
        <h3 className="mb-2 text-base font-semibold text-(--color-gold-soft)">{L("Choghadiya", "चौघड़िया")}</h3>
        <DayRibbon
          day={{ sunrise: day.sunriseMs, sunset: day.sunsetMs, nextSunrise, weekday: day.weekday }}
          now={now}
          timezone={timezone}
          showWindows={false}
        />
      </section>

      <details>
        <summary className="flex min-h-11 items-center gap-2 text-sm font-semibold text-(--color-gold-soft)">
          {L("Hora (planetary hours)", "होरा")}
          {current && (
            <span className="font-normal text-(--color-ink-soft)">
              {L("now", "अभी")}: {planetName(current.lord, lang)}
            </span>
          )}
        </summary>
        <ol className="divide-y divide-(--color-line) text-sm">
          {hora.map((h) => (
            <li
              key={h.start}
              aria-current={h === current ? "time" : undefined}
              className={`px-1 py-2 ${h === current ? "accent-bg rounded-lg" : ""}`}
            >
              <p className="flex flex-wrap justify-between gap-x-3">
                <span className="font-semibold">{planetName(h.lord, lang)}</span>
                <span className="tabular-nums">{span([h.start, h.end])}</span>
              </p>
              <p>
                <span className="text-(--color-good)">{L("Do", "करें")}:</span> {HORA_ADVICE[h.lord].do[lang]}
              </p>
              <p>
                <span className="text-(--color-caution)">{L("Avoid", "न करें")}:</span> {HORA_ADVICE[h.lord].avoid[lang]}
              </p>
            </li>
          ))}
        </ol>
      </details>
    </>
  );
}

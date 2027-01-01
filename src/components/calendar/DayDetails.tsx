"use client";

// Everything about one day: for the personal calendar its quality and advice
// first, then the five limbs with their end times, the Sun and Moon, and the
// day's windows. Rendered in the side panel and in the phone's bottom sheet.

import Link from "next/link";
import { useMemo } from "react";
import { DayTimingsCard } from "@/components/DayTimingsCard";
import { MoonPhase } from "@/components/MoonPhase";
import {
  CHANDRA_WEAK_NOTE,
  TARABALA9,
  TARA_GUIDANCE,
  personalDayQuality,
  type CalendarDayInfo,
} from "@/lib/astro/hinduCalendar";
import { computePanchang, karanaName, moonRiseSet, panchangEnds } from "@/lib/astro/panchang";
import { riseSetAfter } from "@/lib/astro/ephemeris";
import { activeDashas } from "@/lib/astro/dasha";
import { SIGN_NAMES, YOGA_NAMES } from "@/lib/astro/constants";
import type { Kundli } from "@/lib/astro/types";
import type { Place } from "@/lib/place";
import { useI18n } from "@/lib/i18n";
import { nakshatraName, planetName, tithiName } from "@/lib/format";
import { DAY_MS, fmtClockOn, fmtYmd, isoDate, type Ymd } from "./dates";
import { QUALITY_TEXT, QualityMark, qualityLabel } from "./QualityMark";

export interface Personal {
  profileId: number;
  name: string;
  nakshatra: number;
  moonSign: number;
  dasha: Kundli["dasha"];
}

const H3 = "mb-2 text-base font-semibold text-(--color-gold-soft)";

export function DayDetails({
  date,
  info,
  place,
  personal,
  now,
}: {
  date: Ymd;
  info: CalendarDayInfo;
  place: Place;
  personal?: Personal;
  now: number;
}) {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const tz = place.timezone;

  const sky = useMemo(() => {
    const nextDayRise = riseSetAfter("Sun", 1, info.dayEndMs, place.latitude, place.longitude, 1.1);
    return {
      panchang: computePanchang(info.refMs, place.latitude, place.longitude, isoDate(date)),
      ends: panchangEnds(info.refMs),
      moon: moonRiseSet(info.dayStartMs, place.latitude, place.longitude, info.dayEndMs),
      nextSunrise: nextDayRise ?? (info.sunriseMs ?? info.refMs) + DAY_MS,
    };
  }, [date, info, place]);

  const until = (ms: number) => {
    const at = fmtClockOn(ms, date, lang, tz);
    return L(`until ${at}`, `${at} तक`);
  };
  const clock = (ms?: number) => (ms === undefined ? "—" : fmtClockOn(ms, date, lang, tz));

  const limbs: [string, string, number][] = [
    [L("Tithi", "तिथि"), `${tithiName(info.tithi, lang)} (${info.paksha === "shukla" ? L("Shukla", "शुक्ल") : L("Krishna", "कृष्ण")})`, sky.ends.tithiEnd],
    [L("Nakshatra", "नक्षत्र"), nakshatraName(info.nakshatra, lang), sky.ends.nakshatraEnd],
    [L("Yoga", "योग"), YOGA_NAMES[sky.panchang.yoga], sky.ends.yogaEnd],
    [L("Karana", "करण"), karanaName(sky.panchang.karana), sky.ends.karanaEnd],
  ];
  const sunAndMoon: [string, string][] = [
    [L("Sunrise", "सूर्योदय"), clock(info.sunriseMs)],
    [L("Sunset", "सूर्यास्त"), clock(info.sunsetMs)],
    [L("Moonrise", "चंद्रोदय"), clock(sky.moon.moonrise)],
    [L("Moonset", "चंद्रास्त"), clock(sky.moon.moonset)],
  ];

  const q = personal && personalDayQuality(info, personal.nakshatra, personal.moonSign);
  const guidance = q && TARA_GUIDANCE[q.taraIndex];
  const dashas = personal ? activeDashas(personal.dasha, info.refMs).slice(0, 2) : [];

  return (
    <div className="space-y-5">
      <header className="flex items-center gap-4">
        <MoonPhase elongation={info.elongation} size={56} title={tithiName(info.tithi, lang)} />
        <div className="min-w-0">
          <h2 className="text-lg leading-snug font-semibold">
            {fmtYmd(date, lang, { weekday: "long", day: "numeric", month: "long" })}
          </h2>
          {q && (
            <p className={`flex items-center gap-2 font-semibold ${QUALITY_TEXT[q.quality]}`}>
              <QualityMark quality={q.quality} />
              {qualityLabel(q.quality, lang)}
            </p>
          )}
          {info.sankrantiSign !== undefined && (
            <p className="text-sm text-(--color-ink-soft)">
              {L("Sankranti", "संक्रांति")}: {SIGN_NAMES[info.sankrantiSign][lang]}
            </p>
          )}
        </div>
      </header>

      {info.festivals.length > 0 && (
        <ul aria-label={L("Festivals", "त्योहार")} className="accent-bg rounded-lg px-3 py-2">
          {info.festivals.map((f) => (
            <li key={f.en} className="font-medium">
              {lang === "hi" ? f.hi : f.en}
            </li>
          ))}
        </ul>
      )}

      {q && guidance && personal && (
        <section>
          <h3 className={H3}>{L("For you", "आपके लिए")}</h3>
          <dl className="space-y-2 text-sm">
            <div>
              <dt className="font-semibold text-(--color-good)">{L("Do", "करें")}</dt>
              <dd>{guidance.do[lang]}</dd>
            </div>
            <div>
              <dt className="font-semibold text-(--color-caution)">{L("Avoid", "न करें")}</dt>
              <dd>{guidance.avoid[lang]}</dd>
            </div>
            <div>
              <dt className="font-semibold text-(--color-mixed)">{L("Take care", "सावधानी")}</dt>
              <dd>
                {guidance.note[lang]}
                {!q.chandraGood && ` ${CHANDRA_WEAK_NOTE[lang]}`}
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-sm text-(--color-ink-soft)">
            {L("Tara", "तारा")} {TARABALA9[q.taraIndex][lang]}
            {". "}
            {L(`Moon in house ${q.chandraHouse} from yours`, `चंद्र आपकी राशि से भाव ${q.chandraHouse} में`)}
            {dashas.length > 0 && `. ${L("Dasha", "दशा")} ${dashas.map((p) => planetName(p.lord, lang)).join("–")}`}
          </p>
          <Link href={`/guide/${personal.profileId}?date=${isoDate(date)}`} className="btn mt-3 min-h-11">
            {L("Open the daily guide for this date", "इस तिथि का दैनिक मार्गदर्शन खोलें")}
          </Link>
        </section>
      )}

      <section>
        <h3 className={H3}>{L("Panchang at sunrise", "सूर्योदय पर पंचांग")}</h3>
        <dl className="space-y-1 text-sm">
          {limbs.map(([label, value, end]) => (
            <div key={label} className="grid grid-cols-[6rem_1fr] gap-x-3">
              <dt className="text-(--color-ink-soft)">{label}</dt>
              <dd>
                {value} <span className="text-(--color-ink-soft) tabular-nums">{until(end)}</span>
              </dd>
            </div>
          ))}
        </dl>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          {sunAndMoon.map(([label, value]) => (
            <div key={label}>
              <dt className="text-(--color-ink-soft)">{label}</dt>
              <dd className="tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {place.place && (
          <p className="mt-2 text-xs text-(--color-ink-soft)">
            {L(`Times for ${place.place}`, `${place.place} के अनुसार समय`)} ({tz})
          </p>
        )}
      </section>

      <DayTimingsCard day={info} nextSunrise={sky.nextSunrise} now={now} timezone={tz} />
    </div>
  );
}

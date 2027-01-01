"use client";

// Daily guide: what one person should and should not do on a chosen date.
// The hours are calculated on the device; the AI turns them into a plan.

import { Suspense, use, useMemo } from "react";
import { AppShell } from "@/components/AppShell";
import { ProfileTheme } from "@/components/ProfileTheme";
import { Notice, PageHeader, PageLoading, ProfileMissing } from "@/components/ui";
import { useQuery } from "@/components/ai/useQuery";
import { QUALITY_TEXT, QualityMark, qualityLabel } from "@/components/calendar/QualityMark";
import { DAY_MS, fmtYmd, isoDate, safeZone, sameDay, shiftDays, ymdInZone, type Ymd } from "@/components/calendar/dates";
import { DayAiPlan } from "@/components/guide/DayAiPlan";
import { GuideHours, HoraGuide } from "@/components/guide/GuideHours";
import { dayPlan } from "@/lib/astro/dayPlan";
import { riseSetAfter } from "@/lib/astro/ephemeris";
import { CHANDRA_WEAK_NOTE, TARA_GUIDANCE, buildMonthCalendar, personalDayQuality } from "@/lib/astro/hinduCalendar";
import type { Kundli, StoredProfile } from "@/lib/astro/types";
import { useI18n } from "@/lib/i18n";
import { placeOrFallback, useCurrentPlace, type Place } from "@/lib/place";
import { useKundli } from "@/lib/useKundli";
import { useNow } from "@/lib/useNow";

export default function GuidePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <AppShell>
      <Suspense fallback={<PageLoading />}>
        <Loader id={Number(id)} />
      </Suspense>
    </AppShell>
  );
}

function Loader({ id }: { id: number }) {
  const { profile, kundli, loading, error } = useKundli(id);
  const here = useCurrentPlace();
  const place = useMemo<Place | null>(() => {
    if (!profile || here === undefined) return null;
    const p = placeOrFallback(here, profile);
    return { ...p, timezone: safeZone(p.timezone) };
  }, [here, profile]);
  if (loading) return <PageLoading />;
  if (error || !kundli || !profile) return <ProfileMissing message={error} />;
  if (!place) return <PageLoading />;
  return <Guide key={profile.id} profile={profile} kundli={kundli} place={place} />;
}

/** yyyy-mm-dd to a real date between 1900 and 2100, else null */
function parseDate(s: string | null): Ymd | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? "");
  if (!m) return null;
  const date = { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) };
  return date.year >= 1900 && date.year <= 2100 && isoDate(date) === s ? date : null;
}

function Guide({ profile, kundli, place }: { profile: StoredProfile; kundli: Kundli; place: Place }) {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const now = useNow();
  const [params, setQuery] = useQuery();
  const today = ymdInZone(now, place.timezone);
  const date = parseDate(params.get("date")) ?? today;
  const iso = isoDate(date);
  const isToday = sameDay(date, today);

  const { info, nextSunrise, plan } = useMemo(() => {
    const [y, m, d] = iso.split("-").map(Number);
    const info = buildMonthCalendar(y, m - 1, place.latitude, place.longitude, place.timezone)[d - 1];
    const nextSunrise =
      riseSetAfter("Sun", 1, info.dayEndMs, place.latitude, place.longitude, 1.1) ?? (info.sunriseMs ?? info.refMs) + DAY_MS;
    return { info, nextSunrise, plan: dayPlan(info, nextSunrise) };
  }, [iso, place]);

  const moon = kundli.planets.find((p) => p.id === "Moon")!;
  const q = personalDayQuality(info, moon.nakshatra, moon.sign);
  const tara = TARA_GUIDANCE[q.taraIndex];
  const go = (to: Ymd) => setQuery({ date: sameDay(to, today) ? null : isoDate(to) });

  return (
    <ProfileTheme birthdayNumber={kundli.numerology.birthdayNumber}>
      <PageHeader
        title={L("Daily guide", "दैनिक मार्गदर्शन")}
        sub={`${profile.name} · ${L("What to do and what to avoid, hour by hour", "क्या करें और क्या न करें, समय के अनुसार")}`}
      />

      <div className="no-print mb-5 flex flex-wrap items-center gap-2">
        <button type="button" className="btn min-h-11 min-w-11" onClick={() => go(shiftDays(date, -1))} aria-label={L("Previous day", "पिछला दिन")}>
          ←
        </button>
        <input
          type="date"
          aria-label={L("Date", "तिथि")}
          value={iso}
          min="1900-01-01"
          max="2100-12-31"
          onChange={(e) => {
            const to = parseDate(e.target.value);
            if (to) go(to);
          }}
          className="field w-auto"
        />
        <button type="button" className="btn min-h-11 min-w-11" onClick={() => go(shiftDays(date, 1))} aria-label={L("Next day", "अगला दिन")}>
          →
        </button>
        {!isToday && (
          <button type="button" className="btn min-h-11" onClick={() => go(today)}>
            {L("Today", "आज")}
          </button>
        )}
      </div>

      <div className="space-y-5">
        <section className="card p-4 sm:p-5" aria-live="polite">
          <h2 className="font-display text-2xl leading-tight">
            {fmtYmd(date, lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </h2>
          <p className={`mt-1 flex items-center gap-2 font-semibold ${QUALITY_TEXT[q.quality]}`}>
            <QualityMark quality={q.quality} />
            {qualityLabel(q.quality, lang)}
          </p>
          <dl className="mt-3 grid gap-x-8 gap-y-3 text-sm md:grid-cols-3">
            <div>
              <dt className="font-semibold text-(--color-good)">{L("Good day for", "किसके लिए शुभ")}</dt>
              <dd>{tara.do[lang]}</dd>
            </div>
            <div>
              <dt className="font-semibold text-(--color-caution)">{L("Leave for another day", "किसी और दिन करें")}</dt>
              <dd>{tara.avoid[lang]}</dd>
            </div>
            <div>
              <dt className="font-semibold text-(--color-mixed)">{L("Take care", "सावधानी")}</dt>
              <dd>
                {tara.note[lang]}
                {!q.chandraGood && ` ${CHANDRA_WEAK_NOTE[lang]}`}
              </dd>
            </div>
          </dl>
          {info.festivals.length > 0 && <p className="mt-3 text-sm font-medium">{info.festivals.map((f) => f[lang]).join(", ")}</p>}
          <p className="mt-3 text-xs text-(--color-ink-soft)">
            {L(`Times for ${place.place}`, `${place.place} के अनुसार समय`)} ({place.timezone})
          </p>
        </section>

        {plan ? (
          <>
            <DayAiPlan key={iso} date={date} info={info} place={place} plan={plan} profile={profile} kundli={kundli} />
            <GuideHours plan={plan} now={now} timezone={place.timezone} />
            <HoraGuide key={`hora${iso}`} info={info} nextSunrise={nextSunrise} now={now} timezone={place.timezone} />
          </>
        ) : (
          <Notice>
            {L(
              "The Sun does not rise and set here on this day, so its hours can't be worked out.",
              "इस दिन यहाँ सूर्योदय-सूर्यास्त नहीं होता, इसलिए समय नहीं निकाला जा सकता।"
            )}
          </Notice>
        )}
      </div>
    </ProfileTheme>
  );
}

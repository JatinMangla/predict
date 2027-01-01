"use client";

// Today: the sky and the day's timings where you are, then each saved
// kundli with its own reading of the day.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { useI18n, type Lang } from "@/lib/i18n";
import { AppShell } from "@/components/AppShell";
import { DayRibbon, type VedicDay } from "@/components/DayRibbon";
import { DeleteProfile } from "@/components/DeleteProfile";
import { LocationAsk } from "@/components/UseMyLocation";
import { MoonPhase } from "@/components/MoonPhase";
import { useCurrentPlace } from "@/lib/place";
import { getKundli } from "@/lib/kundliCache";
import { siderealLongitude, sunriseSunset } from "@/lib/astro/ephemeris";
import { nakshatraOf } from "@/lib/astro/nakshatra";
import { activeDashas } from "@/lib/astro/dasha";
import { TARABALA9 } from "@/lib/astro/hinduCalendar";
import { fmtDate, nakshatraName, planetName, signName, tithiName } from "@/lib/format";
import type { StoredProfile } from "@/lib/astro/types";

const DAY_MS = 86400 * 1000;
const DELHI = { place: "Delhi", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };

/** The current time, refreshed every 30 s and when the tab becomes visible */
function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => {
      if (!document.hidden) setNow(Date.now());
    };
    setNow(Date.now());
    const id = setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return now;
}

/** The sunrise-to-sunrise day containing `now`, or null where the Sun does not rise */
function vedicDay(now: number, lat: number, lon: number): VedicDay | null {
  let base = now;
  let rs = sunriseSunset(base, lat, lon);
  if (rs.sunrise !== undefined && now < rs.sunrise) {
    base -= DAY_MS;
    rs = sunriseSunset(base, lat, lon);
  }
  const next = sunriseSunset(base + DAY_MS, lat, lon).sunrise;
  if (rs.sunrise === undefined || rs.sunset === undefined || next === undefined) return null;
  // Weekday of the sunrise in local mean solar time
  const weekday = new Date(rs.sunrise + (lon / 15) * 3600 * 1000).getUTCDay();
  return { sunrise: rs.sunrise, sunset: rs.sunset, nextSunrise: next, weekday };
}

function ProfileCard({ p, moonLon, now, lang }: { p: StoredProfile; moonLon: number; now: number; lang: Lang }) {
  const { t } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);

  const natal = useMemo(() => {
    try {
      const k = getKundli(p);
      return { k, moon: k.planets.find((x) => x.id === "Moon")! };
    } catch {
      return null;
    }
  }, [p]);

  const day = natal && (() => {
    const tara = TARABALA9[((nakshatraOf(moonLon) - natal.moon.nakshatra + 27) % 27) % 9];
    const house = ((Math.floor(moonLon / 30) - natal.moon.sign + 12) % 12) + 1;
    const score =
      (tara.good === true ? 1 : tara.good === null ? 0.5 : 0) + ([1, 3, 6, 7, 10, 11].includes(house) ? 1 : 0);
    return { tara, house, score, dasha: activeDashas(natal.k.dasha, now).slice(0, 2).map((d) => d.lord) };
  })();

  const verdict =
    day &&
    (day.score >= 1.5
      ? { cls: "text-emerald-300", text: L("Favourable day", "अनुकूल दिन") }
      : day.score >= 1
        ? { cls: "text-amber-300", text: L("Mixed day", "मिश्रित दिन") }
        : { cls: "text-red-300", text: L("Go carefully today", "आज सावधानी रखें") });

  return (
    <li className="card relative p-5 transition-colors hover:border-(--accent)">
      <h3 className="text-lg font-semibold">
        <Link href={`/kundli/${p.id}`} className="after:absolute after:inset-0 after:rounded-[inherit]">
          {p.name}
        </Link>
      </h3>
      {natal && (
        <p className="text-sm text-(--color-ink-soft)">
          {signName(natal.k.lagna.sign, lang)} {t("ascendant")} · {signName(natal.moon.sign, lang)} {t("moonSign")}
        </p>
      )}
      {day && verdict ? (
        <>
          <p className={`mt-3 font-semibold ${verdict.cls}`}>{verdict.text}</p>
          <p className="text-sm text-(--color-ink-soft)">
            {L("Tara", "तारा")} {lang === "hi" ? day.tara.name.hi : day.tara.name.en},{" "}
            {L(`Moon in house ${day.house} from yours`, `चंद्र आपकी राशि से भाव ${day.house} में`)}
            {day.dasha.length > 0 && (
              <>
                <br />
                {L("Dasha", "दशा")} {day.dasha.map((d) => planetName(d, lang)).join("–")}
              </>
            )}
          </p>
        </>
      ) : (
        <p className="mt-3 text-sm text-red-300">
          {L("This chart can't be computed. Edit the birth details.", "यह कुंडली नहीं बन सकी। जन्म विवरण सुधारें।")}
        </p>
      )}
      <div className="relative z-10 mt-4 flex flex-wrap gap-2">
        <Link href={day ? `/ask/${p.id}` : `/edit/${p.id}`} className="btn">
          {day ? L("Ask a question", "प्रश्न पूछें") : L("Edit", "संपादित करें")}
        </Link>
        {day && (
          <Link href={`/guide/${p.id}`} className="btn">
            {L("Daily guide", "दैनिक मार्गदर्शन")}
          </Link>
        )}
        <DeleteProfile id={p.id!} name={p.name} />
      </div>
    </li>
  );
}

/** Predictions whose time is over and that still need a verdict */
function DuePredictions({ profiles }: { profiles: StoredProfile[] | undefined }) {
  const { lang } = useI18n();
  const today = new Date();
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const due = useLiveQuery(() => db.predictions.where("end").below(iso).filter((p) => !p.result).toArray(), [iso]);
  const counts = (profiles ?? [])
    .map((p) => ({ p, n: due?.filter((d) => d.profileId === p.id).length ?? 0 }))
    .filter((x) => x.n > 0);
  if (!counts.length) return null;
  return (
    <ul className="mb-8 space-y-2">
      {counts.map(({ p, n }) => (
        <li key={p.id}>
          <Link href={`/journal/${p.id}`} className="card flex min-h-11 items-center justify-between gap-3 px-4 py-3 text-sm hover:border-(--accent)">
            <span>
              {lang === "hi"
                ? `${p.name}: ${n} भविष्यवाणियों का समय पूरा हुआ। क्या वे सच हुईं?`
                : `${p.name}: ${n} ${n === 1 ? "prediction has" : "predictions have"} run ${n === 1 ? "its" : "their"} time. Did ${n === 1 ? "it" : "they"} happen?`}
            </span>
            <span className="accent-text font-semibold">{lang === "hi" ? "देखें" : "Check"}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function TodayPage() {
  const { t, lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const profiles = useLiveQuery(() => db.profiles.orderBy("createdAt").reverse().toArray(), []);
  const here = useCurrentPlace();
  const now = useNow();

  // Where you are (Settings), else the newest profile's birthplace, else Delhi.
  // Wait for storage to answer, so the timings never jump between places.
  const ready = profiles !== undefined && here !== undefined;
  const place = here ?? profiles?.[0] ?? DELHI;
  const { latitude, longitude, timezone } = place;

  // Sunrise only changes with the day: recompute hourly, not on every tick
  const hour = now === null ? null : Math.floor(now / 3_600_000);
  const day = useMemo(
    () => (ready && hour !== null ? vedicDay(Math.max(hour * 3_600_000, now ?? 0), latitude, longitude) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `now` is sampled once per hour
    [ready, hour, latitude, longitude]
  );
  const current = day && now !== null && now >= day.nextSunrise ? vedicDay(now, latitude, longitude) : day;

  const sky = useMemo(() => {
    if (now === null) return null;
    const moon = siderealLongitude("Moon", now);
    const elong = (moon - siderealLongitude("Sun", now) + 360) % 360;
    return { moon, elong, tithi: Math.floor(elong / 12), nak: nakshatraOf(moon) };
  }, [now]);

  return (
    <AppShell>
      {here !== undefined && <LocationAsk here={here} />}
      <section className="card mb-8 p-5 sm:p-7" aria-busy={!ready || !sky}>
        {ready && sky && now !== null ? (
          <div className="grid gap-7 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] lg:gap-10">
            <div className="flex items-start gap-4 lg:flex-col">
              <MoonPhase elongation={sky.elong} size={88} title={tithiName(sky.tithi, lang)} />
              <div>
                <h1 className="text-3xl leading-tight">
                  {fmtDate(now, lang, { weekday: "long", year: undefined, month: "long", timeZone: timezone || undefined })}
                </h1>
                <p className="mt-2 text-sm">
                  {sky.tithi < 15 ? t("shukla") : t("krishna")} {tithiName(sky.tithi, lang)}
                  <br />
                  {L("Moon in", "चंद्र")} {nakshatraName(sky.nak, lang)}, {signName(Math.floor(sky.moon / 30), lang)}
                </p>
                <p className="mt-2 text-sm text-(--color-ink-soft)">
                  {place.place}.{" "}
                  <Link href="/settings" className="accent-text underline underline-offset-2">
                    {here ? L("Change place", "स्थान बदलें") : L("Set where you are", "अपना स्थान चुनें")}
                  </Link>
                </p>
              </div>
            </div>
            {current ? (
              <DayRibbon day={current} now={now} timezone={timezone} />
            ) : (
              <p className="text-sm text-(--color-ink-soft)">
                {L(
                  "The Sun doesn't rise or set here today, so choghadiya and Rahu Kaal can't be worked out.",
                  "आज यहाँ सूर्योदय या सूर्यास्त नहीं है, इसलिए चौघड़िया और राहु काल नहीं निकाले जा सकते।"
                )}
              </p>
            )}
          </div>
        ) : (
          <div className="h-64 animate-pulse rounded-xl bg-(--color-surface-3)" />
        )}
      </section>

      <DuePredictions profiles={profiles} />

      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-display text-2xl">{t("savedProfiles")}</h2>
        {profiles && profiles.length > 0 && (
          <Link href="/new" className="btn btn-primary">
            {t("createKundli")}
          </Link>
        )}
      </div>

      {profiles === undefined || !sky || now === null ? (
        <div className="grid animate-pulse gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="card h-48" />
          <div className="card h-48" />
        </div>
      ) : profiles.length === 0 ? (
        <div className="card p-8">
          <p className="text-lg">{L("Add a birth date, time and place to begin.", "आरंभ करने के लिए जन्म तिथि, समय और स्थान जोड़ें।")}</p>
          <p className="mt-1 max-w-prose text-sm text-(--color-ink-soft)">
            {L(
              "The chart is worked out on this device and stays here. Readings, timings and a personal calendar follow from it.",
              "कुंडली इसी डिवाइस पर बनती है और यहीं रहती है। फलादेश, समय और व्यक्तिगत कैलेंडर इसी से बनते हैं।"
            )}
          </p>
          <Link href="/new" className="btn btn-primary mt-5">
            {t("createKundli")}
          </Link>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {profiles.map((p) => (
            <ProfileCard key={p.id} p={p} moonLon={sky.moon} now={now} lang={lang} />
          ))}
        </ul>
      )}
    </AppShell>
  );
}

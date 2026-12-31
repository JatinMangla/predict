"use client";

// Gochar: Sade Sati, where the planets are now read from the natal Moon, and
// every sign change and station of the next 12 months.

import { use, useEffect, useMemo, useState } from "react";
import { useKundli } from "@/lib/useKundli";
import { useI18n } from "@/lib/i18n";
import { AppShell } from "@/components/AppShell";
import { ProfileTheme } from "@/components/ProfileTheme";
import { Notice, PageHeader, PageLoading, ProfileMissing, SectionTitle, Segmented, Spinner } from "@/components/ui";
import {
  currentPositions,
  houseFromMoon,
  sadeSatiPhase,
  FAVOURABLE_FROM_MOON,
  type TransitEvent,
} from "@/lib/astro/transits";
import type { PlanetId } from "@/lib/astro/types";
import { transitEventsTask } from "@/lib/astroTasks";
import { useCurrentPlace, placeOrFallback } from "@/lib/place";
import { TRANSIT_TONE } from "@/lib/interpret/kb/dashaEffects";
import { HOUSE_DOMAINS } from "@/lib/interpret/kb/core";
import { fmtDegInSign, planetName, signName } from "@/lib/format";
import { buildIcs, icsUid } from "@/lib/ics";
import { downloadIcs } from "@/components/calendar/download";
import { DAY_MS, fmtYmd, isoDate, safeZone, ymdInZone } from "@/components/calendar/dates";

const SLOW: PlanetId[] = ["Saturn", "Jupiter", "Rahu", "Ketu"];
const FAST = ["Sun", "Mars", "Mercury", "Venus"] as const;

function Verdict({ good }: { good: boolean }) {
  const { lang } = useI18n();
  return (
    <span className={`shrink-0 text-sm font-medium ${good ? "text-(--color-good)" : "text-(--color-mixed)"}`}>
      {good ? (lang === "hi" ? "अनुकूल" : "Supportive") : lang === "hi" ? "धैर्य रखें" : "Needs patience"}
    </span>
  );
}

export default function TransitsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { profile, kundli, loading, error } = useKundli(Number(id));
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const here = useCurrentPlace();

  const [now] = useState(() => Date.now());
  const positions = useMemo(() => currentPositions(now), [now]);
  const [events, setEvents] = useState<TransitEvent[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [fast, setFast] = useState<"all" | (typeof FAST)[number]>("all");

  useEffect(() => {
    let cancelled = false;
    setEvents(null);
    setFailed(null);
    // let the loading state paint before the scan starts
    const timer = setTimeout(() => {
      transitEventsTask(now, now + 365 * DAY_MS)
        .then((e) => !cancelled && setEvents(e))
        .catch((e: unknown) => !cancelled && setFailed(e instanceof Error ? e.message : String(e)));
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [now, attempt]);

  if (loading) return <AppShell><PageLoading /></AppShell>;
  if (error || !kundli || !profile) return <AppShell><ProfileMissing message={error} /></AppShell>;

  const moonSign = kundli.planets.find((p) => p.id === "Moon")!.sign;
  // dates are read where the person is now
  const zone = safeZone(here === undefined ? profile.timezone : placeOrFallback(here, profile).timezone);
  const saturnHouse = houseFromMoon(moonSign, positions.find((p) => p.id === "Saturn")!.sign);
  const phase = sadeSatiPhase(positions.find((p) => p.id === "Saturn")!.sign, moonSign);
  const sadeSati = {
    none: L(
      `Sade Sati is not running. Saturn is in house ${saturnHouse} from your Moon.`,
      `साढ़े साती नहीं चल रही है। शनि आपकी चंद्र राशि से भाव ${saturnHouse} में है।`
    ),
    rising: L(
      "First of three phases. Saturn is in the sign before your Moon sign. A period for planning expenses, rest and steady habits.",
      "तीन में से पहला चरण। शनि आपकी चंद्र राशि से पिछली राशि में है। खर्च की योजना, आराम और नियमित आदतों का समय।"
    ),
    peak: L(
      "Middle of three phases. Saturn is in your Moon sign. It asks for patience, care of health and finishing what you start.",
      "तीन में से मध्य चरण। शनि आपकी चंद्र राशि में है। धैर्य, स्वास्थ्य का ध्यान और काम पूरे करने का समय।"
    ),
    setting: L(
      "Last of three phases. Saturn is in the sign after your Moon sign. A period for settling money and family matters.",
      "तीन में से अंतिम चरण। शनि आपकी चंद्र राशि से अगली राशि में है। धन और परिवार के मामले सुलझाने का समय।"
    ),
  }[phase];

  const describe = (ev: TransitEvent) => {
    const name = planetName(ev.planet, lang);
    if (ev.type === "ingress" && ev.toSign !== undefined) {
      return L(`${name} enters ${signName(ev.toSign, lang)}`, `${name} ${signName(ev.toSign, lang)} में प्रवेश`);
    }
    return ev.type === "retrograde"
      ? L(`${name} turns retrograde`, `${name} वक्री`)
      : L(`${name} turns direct`, `${name} मार्गी`);
  };

  const byMonth = (list: TransitEvent[]) => {
    const groups: { label: string; items: TransitEvent[] }[] = [];
    for (const ev of list) {
      const label = fmtYmd(ymdInZone(ev.timeMs, zone), lang, { month: "long", year: "numeric" });
      const last = groups[groups.length - 1];
      if (last?.label === label) last.items.push(ev);
      else groups.push({ label, items: [ev] });
    }
    return groups;
  };

  const timeline = (list: TransitEvent[]) =>
    list.length === 0 ? (
      <p className="text-sm text-(--color-ink-soft)">
        {L("No sign changes or stations in the next 12 months.", "अगले 12 महीनों में कोई गोचर परिवर्तन नहीं।")}
      </p>
    ) : (
      <div className="space-y-4">
        {byMonth(list).map((g) => (
          <div key={g.label}>
            <h3 className="mb-1 text-sm font-semibold text-(--color-ink-soft)">{g.label}</h3>
            <ul className="card divide-y divide-(--color-line)">
              {g.items.map((ev) => {
                const house = ev.toSign !== undefined ? houseFromMoon(moonSign, ev.toSign) : null;
                return (
                  <li key={`${ev.planet}-${ev.type}-${ev.timeMs}`} className="flex gap-3 px-4 py-3">
                    <span className="w-14 shrink-0 text-sm text-(--color-ink-soft) tabular-nums">
                      {fmtYmd(ymdInZone(ev.timeMs, zone), lang, { day: "numeric", month: "short" })}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{describe(ev)}</p>
                      {house && (
                        <p className="text-sm text-(--color-ink-soft)">
                          {L(`House ${house} from your Moon`, `चंद्र से भाव ${house}`)}: {HOUSE_DOMAINS[house - 1][lang]}
                        </p>
                      )}
                      {house && <Verdict good={FAVOURABLE_FROM_MOON[ev.planet].includes(house)} />}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    );

  const slow = events?.filter((e) => SLOW.includes(e.planet)) ?? [];
  const others = events?.filter((e) => !SLOW.includes(e.planet)) ?? [];

  const addToCalendar = () => {
    downloadIcs(
      "transits.ics",
      buildIcs(
        slow.map((ev) => {
          const date = isoDate(ymdInZone(ev.timeMs, zone));
          return {
            // month, not instant: a rescan may move the computed time slightly
            uid: icsUid("transit", ev.planet, ev.type, ev.toSign ?? "", date.slice(0, 7)),
            date,
            summary: describe(ev),
          };
        }),
        { now: Date.now(), name: L("Planet transits", "ग्रह गोचर") }
      )
    );
  };

  return (
    <ProfileTheme birthdayNumber={kundli.numerology.birthdayNumber}>
      <AppShell>
        <div className="mx-auto max-w-5xl">
          <PageHeader
            title={L(`Transits for ${profile.name}`, `${profile.name} का गोचर`)}
            sub={L("Read from your Moon sign", "आपकी चंद्र राशि से")}
          />

          <div className="mb-6">
            <Notice>
              <strong>{L("Sade Sati", "साढ़े साती")}.</strong> {sadeSati}
            </Notice>
          </div>

          <div className="grid items-start gap-6 lg:grid-cols-2">
            <section>
              <SectionTitle>{L("The sky now", "वर्तमान ग्रह स्थिति")}</SectionTitle>
              <ul className="card divide-y divide-(--color-line)">
                {positions.map((p) => {
                  const h = houseFromMoon(moonSign, p.sign);
                  const good = FAVOURABLE_FROM_MOON[p.id].includes(h);
                  const tone = TRANSIT_TONE[p.id][good ? "good" : "bad"];
                  return (
                    <li key={p.id} className="px-4 py-3">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="font-semibold">{planetName(p.id, lang)}</span>
                        <Verdict good={good} />
                      </div>
                      <p className="text-sm tabular-nums">
                        {signName(p.sign, lang)} {fmtDegInSign(p.degInSign)}
                        {p.retrograde && p.id !== "Rahu" && p.id !== "Ketu" ? `, ${L("retrograde", "वक्री")}` : ""}
                      </p>
                      <p className="text-sm text-(--color-ink-soft)">
                        {L(`House ${h}`, `भाव ${h}`)}: {tone[lang]}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section aria-busy={!events && !failed}>
              <SectionTitle
                aside={
                  slow.length > 0 && (
                    <button type="button" className="btn no-print min-h-11" onClick={addToCalendar}>
                      {L("Add to my calendar", "कैलेंडर में जोड़ें")}
                    </button>
                  )
                }
              >
                {L("Slow planets, next 12 months", "धीमे ग्रह, अगले 12 महीने")}
              </SectionTitle>
              {failed ? (
                <Notice
                  tone="error"
                  action={
                    <button type="button" className="btn min-h-11" onClick={() => setAttempt((a) => a + 1)}>
                      {L("Try again", "फिर प्रयास करें")}
                    </button>
                  }
                >
                  {L("The transits could not be computed.", "गोचर की गणना नहीं हो सकी।")} {failed}
                </Notice>
              ) : !events ? (
                <Spinner label={L("Computing the next 12 months", "अगले 12 महीनों की गणना")} />
              ) : (
                <>
                  {timeline(slow)}
                  <details className="mt-5">
                    <summary className="flex min-h-11 items-center font-semibold text-(--color-gold-soft)">
                      {L(`Faster planets (${others.length})`, `तेज़ ग्रह (${others.length})`)}
                    </summary>
                    <div className="mb-4">
                      <Segmented
                        label={L("Planet", "ग्रह")}
                        value={fast}
                        onChange={setFast}
                        options={[
                          { value: "all" as const, label: L("All", "सभी") },
                          ...FAST.map((p) => ({ value: p, label: planetName(p, lang) })),
                        ]}
                      />
                    </div>
                    {timeline(fast === "all" ? others : others.filter((e) => e.planet === fast))}
                  </details>
                </>
              )}
            </section>
          </div>
        </div>
      </AppShell>
    </ProfileTheme>
  );
}

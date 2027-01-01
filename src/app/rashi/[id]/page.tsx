"use client";

// Life-area reading. The answer comes first (scored dates and clock times for
// the chosen period), then the AI reading, then the reasons from the chart.
// A pasted forecast can also be tested against this chart.

import { Suspense, use, useCallback, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { ProfileTheme } from "@/components/ProfileTheme";
import { PageHeader, PageLoading, ProfileMissing, SectionTitle } from "@/components/ui";
import { AiReading } from "@/components/ai/AiReading";
import { DayRow } from "@/components/ai/DayRow";
import { ReadingControls } from "@/components/ai/ReadingControls";
import { TaskStatus } from "@/components/ai/TaskStatus";
import { useL } from "@/components/ai/useL";
import { useReadingChoice } from "@/components/ai/useReadingChoice";
import type { StreamIo } from "@/components/ai/useStream";
import { useTask } from "@/components/ai/useTask";
import { useKundli } from "@/lib/useKundli";
import { useI18n } from "@/lib/i18n";
import { callAi, type AiConfig } from "@/lib/aiClient";
import { dayWindowsTask, funnelTask, type Where } from "@/lib/astroTasks";
import { placeOrFallback, useCurrentPlace } from "@/lib/place";
import { readingKey, readingVersion, textHash } from "@/lib/readings";
import { bestDays, cautionDays, type FavourableWindow } from "@/lib/astro/favourableWindows";
import { currentTransitPeriod } from "@/lib/astro/planetPeriods";
import { HOUSE_KEYWORDS, PLANET_TONE_KEYWORDS } from "@/lib/interpret/kb/transitKeywords";
import type { CategoryDef } from "@/lib/interpret/categories";
import { SIGN_LORDS } from "@/lib/astro/constants";
import type { Kundli, PlanetId, StoredProfile } from "@/lib/astro/types";
import { SaveToJournal } from "@/components/journal/SaveToJournal";
import { draftsFromReading } from "@/lib/journal";
import { addCivilDays, civilDate, zoneName } from "@/lib/astro/civil";
import { areaOutlook, likelihood } from "@/lib/astro/outlook";
import { rashiEvidence } from "@/lib/rashiEvidence";
import { OutlookCard } from "@/components/ai/OutlookCard";
import { ordinal } from "@/lib/interpret/kb/core";
import { fmtDate, fmtDegInSign, fmtTime, nakshatraName, planetName, signName } from "@/lib/format";

export default function RashiPage({ params }: { params: Promise<{ id: string }> }) {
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
  if (loading || here === undefined) return <PageLoading />;
  if (error || !kundli || !profile) return <ProfileMissing message={error} />;
  return <Rashi key={profile.id} profile={profile} kundli={kundli} here={here} />;
}

/** Computed days handed to the AI verbatim */
function windowTable(list: FavourableWindow[], timezone: string): string {
  const time = (ms: number) => fmtTime(ms, "en", timezone);
  return list
    .map((w) => {
      const day = new Date(w.dayStartMs + 43200000).toLocaleDateString("en-IN", {
        weekday: "long",
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: timezone || undefined,
      });
      const best = w.bestFrom !== undefined ? `${time(w.bestFrom)}-${time(w.bestTo!)}` : "no best window on this day (do not state one)";
      const avoid = w.avoidFrom !== undefined ? `${time(w.avoidFrom)}-${time(w.avoidTo!)}` : "none";
      return `${day} | score ${w.score}/100 (${w.rating}) | tara ${w.taraName.en} | Moon transits YOUR ${ordinal(w.moonHouseFromLagna)} house from lagna${w.moonBindus !== null ? ` (${w.moonBindus} bindus)` : ""} | running dasha lord ${w.dashaLord ?? "?"}${w.dashaSupports ? " (activates this area)" : ""} | best window ${best} | blocked window ${avoid}${w.festivals.length ? ` | festival: ${w.festivals[0].en}` : ""}`;
    })
    .join("\n");
}

function Rashi({
  profile,
  kundli,
  here,
}: {
  profile: StoredProfile;
  kundli: Kundli;
  here: Exclude<ReturnType<typeof useCurrentPlace>, undefined>;
}) {
  const { t, lang } = useI18n();
  const L = useL();
  const choice = useReadingChoice("daily");
  const { category, period, fromMs, days, anchor, scopeLabel } = choice;
  const profileId = profile.id!;
  const version = readingVersion([profile]);
  const moon = kundli.planets.find((p) => p.id === "Moon")!;

  const where = useMemo((): Where => {
    const p = placeOrFallback(here, profile);
    return { latitude: p.latitude, longitude: p.longitude, timezone: p.timezone };
  }, [here, profile]);

  const task = useCallback(
    () => dayWindowsTask(kundli, category.houses, category.karakas, fromMs, days, where),
    [kundli, category, fromMs, days, where]
  );
  const windows = useTask(task);
  const list = useMemo(() => {
    if (!windows.data) return null;
    return period === "daily" ? windows.data.slice(0, 1) : period === "weekly" ? windows.data.slice(0, 7) : windows.data;
  }, [windows.data, period]);

  const isSchedule = period === "daily" || period === "weekly";

  // The same five-step calculation as Precision Timing, for this area
  const funnelJob = useCallback(
    () => funnelTask(kundli, category.houses, category.karakas, { kind: period, fromMs, days }, where),
    [kundli, category, period, fromMs, days, where]
  );
  const funnel = useTask(funnelJob);
  const toMs = useMemo(
    () => addCivilDays(fromMs, days, zoneName(where.timezone)),
    [fromMs, days, where.timezone]
  );
  const outlook = useMemo(
    () => funnel.data && areaOutlook(kundli, category, funnel.data, toMs),
    [kundli, category, funnel.data, toMs]
  );

  const request = (cfg: AiConfig, io: StreamIo) => {
    const evidence = rashiEvidence(kundli, category, funnel.data!, outlook!, toMs, where.timezone);
    const area = `Life area: ${category.label.en} (${category.scope.en}).`;
    // The best and worst of the scanned days, so a long reading can name dates
    const table = isSchedule ? list! : [...bestDays(list!, 6), ...cautionDays(list!, 4)];
    const question =
      `${area}\n` +
      (isSchedule ? `Make the date-and-time action plan for ${scopeLabel}.\n\n` : `Give the reading for ${scopeLabel}.\n\n`) +
      `${evidence}\n\n` +
      `${isSchedule ? "PRE-COMPUTED WINDOWS" : "BEST AND WORST DAYS"} (use these exact dates and times):\n${windowTable(table, where.timezone)}`;
    return callAi(question.slice(0, 8000), kundli, lang, cfg, isSchedule ? "schedule" : "rashi", {
      ...io,
      currentPlace: here?.place,
      // dashas and transits as they stand in the chosen period
      atMs: Math.max(fromMs, Math.min(Date.now(), toMs - 1)),
    });
  };

  const toDate = (ms: number) => civilDate(ms, zoneName(where.timezone));
  const areaName = lang === "hi" ? category.label.hi : category.label.en;

  return (
    <ProfileTheme birthdayNumber={kundli.numerology.birthdayNumber}>
      <div className="mx-auto max-w-3xl space-y-4">
        <PageHeader
          title={t("rashiNav")}
          sub={`${profile.name} · ${t("ascendant")} ${signName(kundli.lagna.sign, lang)} ${fmtDegInSign(kundli.lagna.degInSign)} · ${t("moonSign")} ${signName(moon.sign, lang)} · ${nakshatraName(moon.nakshatra, lang)}`}
        />
        <ReadingControls choice={choice} areaLabel={L("Life area", "जीवन क्षेत्र")} />

        {outlook ? (
          <OutlookCard outlook={outlook} title={`${areaName}: ${t(period)}`} timezone={isSchedule ? undefined : where.timezone}
            footer={
              !isSchedule && (
                <SaveToJournal
                  profileId={profileId}
                  source="app"
                  area={category.key}
                  label={L("Save to my journal", "डायरी में सहेजें")}
                  drafts={outlook.stretches.flatMap((s) => {
                    const chance = likelihood(s.lean);
                    return chance
                      ? [
                          {
                            text:
                              s.lean > 0
                                ? L(`${areaName}: a good time`, `${areaName}: अच्छा समय`)
                                : L(`${areaName}: a difficult time`, `${areaName}: कठिन समय`),
                            start: toDate(s.startMs),
                            end: toDate(s.endMs - 1),
                            chance,
                          },
                        ]
                      : [];
                  })}
                />
              )
            }
          />
        ) : (
          <section className="card p-4 sm:p-5">
            <TaskStatus error={funnel.error} onRetry={funnel.retry} />
          </section>
        )}

        {!list ? (
          <section className="card p-4 sm:p-5">
            <TaskStatus error={windows.error} onRetry={windows.retry} />
          </section>
        ) : isSchedule ? (
          <DayList title={L("Day by day", "दिन-प्रतिदिन")} list={list} timezone={where.timezone} />
        ) : (
          <>
            <DayList title={L("Best dates", "शुभ तिथियाँ")} list={bestDays(list, period === "yearly" ? 10 : 6)} timezone={where.timezone} />
            <DayList title={L("Dates to avoid", "टालने योग्य तिथियाँ")} list={cautionDays(list, 5)} timezone={where.timezone} />
          </>
        )}

        <AiReading
          subject={readingKey("rashi", profileId, category.key, period, anchor, where.timezone, lang, "2")}
          version={version}
          profileIds={[profileId]}
          title={isSchedule ? t("timeWisePlan") : t("personalReading")}
          buttonLabel={L("Get AI reading", "AI फलादेश लें")}
          request={request}
          disabled={!list?.length || !outlook}
          after={(answer) =>
            !isSchedule &&
            outlook && (
              <SaveToJournal
                profileId={profileId}
                source="ai"
                area={category.key}
                label={L("Save these predictions to my journal", "ये भविष्यवाणियाँ डायरी में सहेजें")}
                drafts={draftsFromReading(answer, outlook.stretches, { start: toDate(fromMs), end: toDate(toMs - 1) }, toDate)}
              />
            )
          }
        />

        <ChartFactors kundli={kundli} category={category} />
        <PlanetPeriods kundli={kundli} category={category} />
        <VerifyForecast profileId={profileId} version={version} kundli={kundli} />
        <p className="text-xs text-(--color-ink-soft)">{t("lagnaBasedNote")}</p>
      </div>
    </ProfileTheme>
  );
}

function DayList({ title, list, timezone }: { title: string; list: FavourableWindow[]; timezone: string }) {
  const L = useL();
  return (
    <section className="card p-4 sm:p-5">
      <SectionTitle>{title}</SectionTitle>
      {list.length === 0 ? (
        <p className="text-sm text-(--color-ink-soft)">{L("No such dates in this period.", "इस अवधि में ऐसी कोई तिथि नहीं।")}</p>
      ) : (
        <ul className="divide-y divide-(--color-line)">
          {list.map((w) => (
            <DayRow key={w.dayStartMs} w={w} timezone={timezone} />
          ))}
        </ul>
      )}
    </section>
  );
}

const SUMMARY = "flex min-h-11 cursor-pointer items-center text-base font-semibold text-(--color-gold-soft)";

/** Natal placements deciding the area — evidence only, no dates */
function ChartFactors({ kundli, category }: { kundli: Kundli; category: CategoryDef }) {
  const { t, lang } = useI18n();
  const L = useL();

  const row = (label: string, id: PlanetId, prefix: string) => {
    const p = kundli.planets.find((x) => x.id === id)!;
    const strong = ["exalted", "own", "moolatrikona"].includes(p.dignity);
    const weak = ["debilitated", "enemy"].includes(p.dignity) || p.combust;
    return (
      <li key={label} className="py-2 text-sm">
        <span className="font-medium">{label}</span>{" "}
        <span className={strong ? "text-(--color-good)" : weak ? "text-(--color-caution)" : "text-(--color-ink-soft)"}>
          ({strong ? L("supports", "सहायक") : weak ? L("weak", "निर्बल") : L("neutral", "सामान्य")})
        </span>
        <p className="text-(--color-ink-soft)">
          {prefix}
          {t("house")} {p.house} ({signName(p.sign, lang)}, {fmtDegInSign(p.degInSign)}, {t(p.dignity as never)}
          {p.combust ? `, ${t("combust")}` : ""})
        </p>
      </li>
    );
  };

  return (
    <details className="card px-4 py-2 sm:px-5">
      <summary className={SUMMARY}>{t("chartFactors")}</summary>
      <ul className="divide-y divide-(--color-line)">
        {category.houses.map((h) => {
          const sign = (kundli.lagna.sign + h - 1) % 12;
          const lord = SIGN_LORDS[sign];
          return row(
            `${t("houses")} ${h} — ${signName(sign, lang)}`,
            lord,
            `${t("lord")} ${planetName(lord, lang)} → `
          );
        })}
        {category.karakas.map((k) => row(`${t("karaka")} ${planetName(k, lang)}`, k, ""))}
      </ul>
      <p className="py-2 text-xs text-(--color-ink-soft)">
        {t("varga")}: {category.varga}
      </p>
    </details>
  );
}

/** Calculated only once opened */
function PlanetPeriods({ kundli, category }: { kundli: Kundli; category: CategoryDef }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <details className="card px-4 py-2 sm:px-5" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className={SUMMARY}>{t("planetPeriods")}</summary>
      {open && <PlanetPeriodList kundli={kundli} category={category} />}
    </details>
  );
}

function PlanetPeriodList({ kundli, category }: { kundli: Kundli; category: CategoryDef }) {
  const { t, lang } = useI18n();
  const periods = useMemo(() => {
    const ids = new Set<PlanetId>(category.karakas);
    for (const h of category.houses) ids.add(SIGN_LORDS[(kundli.lagna.sign + h - 1) % 12]);
    return [...ids].map((pid) => currentTransitPeriod(pid, kundli));
  }, [kundli, category]);
  const when = (ms: number | null | undefined) =>
    ms ? `${fmtDate(ms, lang)} ${fmtTime(ms, lang)}` : "—";

  return (
    <>
      <ul className="divide-y divide-(--color-line)">
        {periods.map((p) => {
          const good = p.judgement.favourable;
          const hk = HOUSE_KEYWORDS[p.judgement.houseFromLagna - 1];
          const words = [hk[0], hk[1], PLANET_TONE_KEYWORDS[p.planet][good ? "good" : "bad"]];
          return (
            <li key={p.planet} className="py-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span>
                  <span className="font-medium">{planetName(p.planet, lang)}</span>{" "}
                  <span className="text-(--color-ink-soft)">
                    {signName(p.sign, lang)} {fmtDegInSign(p.degInSign)}
                    {p.retrograde && p.planet !== "Rahu" && p.planet !== "Ketu" ? ` · ${t("retrograde")}` : ""}
                  </span>
                </span>
                <span className={good ? "text-(--color-good)" : "text-(--color-caution)"}>
                  {good ? t("favourable") : t("unfavourable")}
                </span>
              </div>
              <p>{words.map((k) => (lang === "hi" ? k.hi : k.en)).join(", ")}</p>
              <p className="mt-1 text-xs text-(--color-ink-soft)">
                {t("stayFrom")}: {when(p.enteredMs)} · {t("stayTill")}: {when(p.leavesMs)}
              </p>
              <p className="text-xs text-(--color-ink-soft)">
                {t("yourHouse")} {p.judgement.houseFromLagna}
                {p.judgement.rules.length > 0 && ` · ${t("rulesHouses")} ${p.judgement.rules.join(", ")}`}
                {p.judgement.bindus !== null && ` · ${p.judgement.bindus}/8 ${t("bindus")}`}
                {` · ${p.judgement.nature === "neutral" ? t("neutralNature") : t(p.judgement.nature as never)}`}
              </p>
            </li>
          );
        })}
      </ul>
      <p className="py-2 text-xs text-(--color-ink-soft)">{t("planetPeriodsNote")}</p>
    </>
  );
}

function VerifyForecast({ profileId, version, kundli }: { profileId: number; version: string; kundli: Kundli }) {
  const { t, lang } = useI18n();
  const [pasted, setPasted] = useState("");
  const [busy, setBusy] = useState(false);
  const text = pasted.trim();

  const request = (cfg: AiConfig, io: StreamIo) =>
    callAi(
      `Here is a prediction made for my Moon sign by someone else. Test every claim against MY chart and keep only what is actually true for me:\n\n"""\n${text.slice(0, 3500)}\n"""`,
      kundli,
      lang,
      cfg,
      "verify",
      io
    );

  return (
    <details className="card px-4 py-2 sm:px-5">
      <summary className={SUMMARY}>{t("verifyForecast")}</summary>
      <div className="space-y-3 pb-3">
        <p className="text-sm text-(--color-ink-soft)">{t("verifyForecastNote")}</p>
        <textarea
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
          readOnly={busy}
          aria-label={t("verifyPlaceholder")}
          placeholder={t("verifyPlaceholder")}
          rows={5}
          maxLength={3500}
          className="field"
        />
        <p className="text-xs text-(--color-ink-soft)">{pasted.length}/3500</p>
        <AiReading
          bare
          primary={false}
          subject={readingKey("verify", profileId, textHash(text), lang)}
          version={version}
          profileIds={[profileId]}
          title={lang === "hi" ? "जाँच का परिणाम" : "Result"}
          buttonLabel={t("checkAgainstMyChart")}
          request={request}
          disabled={!text}
          onBusyChange={setBusy}
        />
      </div>
    </details>
  );
}

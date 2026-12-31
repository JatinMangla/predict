"use client";

// Precision Timing. The answer comes first (the best days and clock times in
// the chosen period) with the AI verdict, then the classical steps behind it:
// natal promise, dasha periods, transits and birth-time confidence.

import { Suspense, use, useCallback, useMemo, type ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { ProfileTheme } from "@/components/ProfileTheme";
import { PageHeader, PageLoading, ProfileMissing, SectionTitle } from "@/components/ui";
import { AiReading } from "@/components/ai/AiReading";
import { DayRow } from "@/components/ai/DayRow";
import { ReadingControls } from "@/components/ai/ReadingControls";
import { TaskStatus } from "@/components/ai/TaskStatus";
import { utcDate } from "@/components/ai/dates";
import { useL } from "@/components/ai/useL";
import { useReadingChoice } from "@/components/ai/useReadingChoice";
import type { StreamIo } from "@/components/ai/useStream";
import { useTask } from "@/components/ai/useTask";
import { useKundli } from "@/lib/useKundli";
import { useI18n } from "@/lib/i18n";
import { callAi, type AiConfig } from "@/lib/aiClient";
import { funnelTask, type Where } from "@/lib/astroTasks";
import { placeOrFallback, useCurrentPlace } from "@/lib/place";
import { readingKey, readingVersion } from "@/lib/readings";
import type { PrecisionFunnel } from "@/lib/astro/precisionTiming";
import type { Kundli, StoredProfile } from "@/lib/astro/types";
import { fmtDate, fmtTime, planetName } from "@/lib/format";

export default function TimingPage({ params }: { params: Promise<{ id: string }> }) {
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
  return (
    <Timing key={profile.id} profile={profile} kundli={kundli} current={here} />
  );
}

/** The calculated steps as text for the AI */
function funnelQuestion(f: PrecisionFunnel, area: string, scopeLabel: string, timezone: string): string {
  // Say so when a day has no window (Abhijit is skipped on Wednesdays):
  // given a blank, the AI filled in a time of its own
  const span = (from: number | undefined, to: number | undefined, none: string) =>
    from && to ? `${fmtTime(from, "en", timezone)}-${fmtTime(to, "en", timezone)}` : none;
  const dashaLines = f.step3
    .map((w) => `${w.mahaLord}-${w.antarLord}: ${utcDate(w.startMs)} to ${utcDate(w.endMs)} (relevance ${w.relevance}/100; ${w.reasons.join("; ")})`)
    .join("\n");
  const gocharaLines = f.step4
    .map((w) => `${w.planet}: ${utcDate(w.startMs)} to ${utcDate(w.endMs)} — ${w.note}, H${w.houseFromLagna} from lagna / H${w.houseFromChandra} from Moon${w.bindus !== null ? `, ${w.bindus} bindus` : ""}`)
    .join("\n");
  const muhurtaLines = f.step5
    .map((w) => `${utcDate(w.dayStartMs + 43200000)} score ${w.score}/100, act: ${span(w.bestFrom, w.bestTo, "no best window on this day (do not state one)")}, avoid: ${span(w.avoidFrom, w.avoidTo, "no blocked window")}`)
    .join("\n");

  return (
    `Life area: ${area}.\n` +
    `Timeframe under examination: ${scopeLabel}.\n` +
    `I have already run the classical five-step precision funnel on this chart for that timeframe. Read it as a whole and give the final verdict.\n\n` +
    `STEP 1 — Birth-time confidence: lagna stable ${f.step1.lagnaMinutesBefore}min before / ${f.step1.lagnaMinutesAfter}min after the stated time; navamsa lagna stable only ${f.step1.navamsaMinutesBefore}/${f.step1.navamsaMinutesAfter}min (confidence: ${f.step1.confidence}).\n\n` +
    `STEP 2 — Natal promise: ${f.step2.score}/100 (${f.step2.verdict}).\nSupports: ${f.step2.supports.join("; ") || "none"}\nBlocks: ${f.step2.blocks.join("; ") || "none"}\n\n` +
    `STEP 3 — Dasha windows:\n${dashaLines || "none relevant"}\n\n` +
    `STEP 4 — Gochara windows:\n${gocharaLines || "none"}\n\n` +
    `STEP 5 — Muhurta candidates:\n${muhurtaLines || "none"}\n\n` +
    `Answer for ${scopeLabel}: (a) does the chart promise this at all and how strongly, (b) which running period drives it and why, (c) the strongest stretch inside the timeframe, (d) the exact date and clock window to act, (e) what to avoid and any precaution. Use the supplied dates and times exactly.`
  );
}

function Timing({
  profile,
  kundli,
  current,
}: {
  profile: StoredProfile;
  kundli: Kundli;
  current: Exclude<ReturnType<typeof useCurrentPlace>, undefined>;
}) {
  const { t, lang } = useI18n();
  const L = useL();
  const choice = useReadingChoice("monthly");
  const { category, period, fromMs, days, anchor, scopeLabel } = choice;
  const profileId = profile.id!;

  const where = useMemo((): Where => {
    const p = placeOrFallback(current, profile);
    return { latitude: p.latitude, longitude: p.longitude, timezone: p.timezone };
  }, [current, profile]);

  const task = useCallback(
    () => funnelTask(kundli, category.houses, category.karakas, { kind: period, fromMs, days }, where),
    [kundli, category, period, fromMs, days, where]
  );
  const { data: funnel, error, retry } = useTask(task);

  const request = (cfg: AiConfig, io: StreamIo) =>
    callAi(
      funnelQuestion(funnel!, `${category.label.en} (${category.scope.en})`, scopeLabel, where.timezone),
      kundli,
      lang,
      cfg,
      "schedule",
      { ...io, currentPlace: current?.place }
    );

  const short = period === "daily" || period === "weekly";

  return (
    <ProfileTheme birthdayNumber={kundli.numerology.birthdayNumber}>
      <div className="mx-auto max-w-3xl space-y-4">
        <PageHeader title={t("precisionTiming")} sub={`${profile.name} · ${t("precisionTimingNote")}`} />
        <ReadingControls choice={choice} areaLabel={L("What do you want to time?", "किस कार्य का समय देखना है?")} />

        <section className="card p-4 sm:p-5">
          <SectionTitle>
            {period === "daily" || period === "weekly"
              ? L("Day by day", "दिन-प्रतिदिन")
              : L("Best days to act", "कार्य के लिए श्रेष्ठ दिन")}
          </SectionTitle>
          {!funnel ? (
            <TaskStatus error={error} onRetry={retry} />
          ) : (
            <>
              <p className="text-sm">
                {L("Your chart's support for this goal", "इस लक्ष्य के लिए कुंडली का समर्थन")}:{" "}
                <span className="font-semibold">
                  {t(`promise_${funnel.step2.verdict}` as never)} ({funnel.step2.score}/100)
                </span>
              </p>
              {funnel.step5.length === 0 ? (
                <p className="mt-2 text-sm text-(--color-ink-soft)">
                  {funnel.step5Reason?.[lang] ??
                    L("No suitable day in this period.", "इस अवधि में उपयुक्त दिन नहीं।")}{" "}
                  {period !== "yearly" && L("Try a longer period.", "लंबी अवधि चुनें।")}
                </p>
              ) : (
                <ul className="divide-y divide-(--color-line)">
                  {funnel.step5.map((w) => (
                    <DayRow key={w.dayStartMs} w={w} timezone={where.timezone} />
                  ))}
                </ul>
              )}
            </>
          )}
        </section>

        <AiReading
          subject={readingKey("timing", profileId, category.key, period, anchor, where.timezone, lang)}
          version={readingVersion([profile])}
          profileIds={[profileId]}
          title={t("finalVerdict")}
          buttonLabel={L("Get AI verdict", "AI निर्णय लें")}
          request={request}
          disabled={!funnel}
        />

        {funnel && <Reasons funnel={funnel} short={short} />}
      </div>
    </ProfileTheme>
  );
}

function Step({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <details className="card px-4 py-2 sm:px-5">
      <summary className="min-h-11 cursor-pointer py-1">
        <span className="text-base font-semibold text-(--color-gold-soft)">{title}</span>
        <span className="block text-xs text-(--color-ink-soft)">{subtitle}</span>
      </summary>
      <div className="py-2 text-sm">{children}</div>
    </details>
  );
}

function Reasons({ funnel, short }: { funnel: PrecisionFunnel; short: boolean }) {
  const { t, lang } = useI18n();
  const factors = (label: string, list: string[], tone: string) => (
    <div>
      <p className={`font-medium ${tone}`}>{label}</p>
      <ul className="list-disc space-y-1 pl-5 text-(--color-ink-soft)">
        {list.length ? list.map((s, i) => <li key={i}>{s}</li>) : <li>—</li>}
      </ul>
    </div>
  );
  const { step1, step2, step3, step4 } = funnel;

  return (
    <>
      <Step title={t("step2Title")} subtitle={t("step2Sub")}>
        <div className="grid gap-3 md:grid-cols-2">
          {factors(t("supportiveFactors"), step2.supports, "text-(--color-good)")}
          {factors(t("challengesLabel"), step2.blocks, "text-(--color-caution)")}
        </div>
      </Step>

      <Step title={t("step3Title")} subtitle={short ? t("step3SubShort") : t("step3Sub")}>
        {step3.length === 0 ? (
          <p className="text-(--color-ink-soft)">—</p>
        ) : (
          <ul className="divide-y divide-(--color-line)">
            {step3.map((w, i) => (
              <li key={i} className="py-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">
                    {planetName(w.mahaLord, lang)} – {planetName(w.antarLord, lang)}
                    {w.pratyantarLord && ` – ${planetName(w.pratyantarLord, lang)}`}
                  </span>
                  <span>{w.relevance}/100</span>
                </div>
                <p className="text-(--color-ink-soft)">
                  {fmtDate(w.startMs, lang)} → {fmtDate(w.endMs, lang)}
                </p>
                <p className="text-xs text-(--color-ink-soft)">{w.reasons.join(" · ")}</p>
              </li>
            ))}
          </ul>
        )}
      </Step>

      <Step title={t("step4Title")} subtitle={short ? t("step4SubShort") : t("step4Sub")}>
        {step4.length === 0 ? (
          <p className="text-(--color-ink-soft)">{t("noGocharaWindow")}</p>
        ) : (
          <ul className="divide-y divide-(--color-line)">
            {step4.map((w, i) => (
              <li key={i} className="py-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">{planetName(w.planet, lang)}</span>
                  <span className="text-(--color-ink-soft)">
                    {fmtDate(w.startMs, lang)} → {fmtDate(w.endMs, lang)}
                  </span>
                </div>
                <p className="text-xs text-(--color-ink-soft)">
                  {t("yourHouse")} {w.houseFromLagna} · {t("fromChandra")} {w.houseFromChandra}
                  {w.bindus !== null && ` · ${w.bindus}/8 ${t("bindus")}`}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Step>

      <Step title={t("step1Title")} subtitle={t("step1Sub")}>
        <p className="font-medium">{t(`btr_${step1.confidence}` as never)}</p>
        <p className="text-(--color-ink-soft)">
          {t("lagnaStable")}: −{step1.lagnaMinutesBefore} / +{step1.lagnaMinutesAfter} {t("minutes")}
        </p>
        <p className="text-(--color-ink-soft)">
          {t("navamsaStable")}: −{step1.navamsaMinutesBefore} / +{step1.navamsaMinutesAfter} {t("minutes")}
        </p>
        <p className="mt-1 text-xs text-(--color-ink-soft)">{t("btrNote")}</p>
      </Step>
    </>
  );
}

"use client";

import type { ReactNode } from "react";
import { likelihood, type Outlook, type Say } from "@/lib/astro/outlook";
import { fmtDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { SectionTitle } from "@/components/ui";
import { useL } from "./useL";

/** The calculated verdict, with the three witnesses behind it */
export function OutlookCard({
  outlook,
  title,
  timezone,
  footer,
}: {
  outlook: Outlook;
  title: string;
  /** given for longer periods: lists the dated windows in this zone */
  timezone?: string;
  footer?: ReactNode;
}) {
  const L = useL();
  const { lang } = useI18n();
  const chance = {
    high: L("high likelihood", "उच्च संभावना"),
    medium: L("medium likelihood", "मध्यम संभावना"),
    low: L("low likelihood", "कम संभावना"),
  };
  const day = (ms: number) => fmtDate(ms, lang, { timeZone: timezone || undefined });
  // a slight lean must not read like a promise
  const slight = outlook.confidence === "low";
  const verdict = {
    favourable: { text: slight ? L("Slightly favourable", "थोड़ा अनुकूल") : L("Favourable", "अनुकूल"), cls: "text-(--color-good)" },
    mixed: { text: L("Mixed", "मिश्रित"), cls: "text-(--color-mixed)" },
    unfavourable: { text: slight ? L("Slightly difficult", "थोड़ा कठिन") : L("Difficult", "कठिन"), cls: "text-(--color-caution)" },
  }[outlook.verdict];
  const confidence = {
    high: L("High confidence: all three agree", "उच्च विश्वास: तीनों सहमत हैं"),
    medium: L("Medium confidence: two agree and nothing opposes", "मध्यम विश्वास: दो सहमत हैं, कोई विरोध नहीं"),
    low: L("Low confidence: only a slight lean", "कम विश्वास: केवल हल्का झुकाव"),
  }[outlook.confidence];
  const allNeutral = !outlook.chart.say && !outlook.dasha.say && !outlook.transit.say;
  const word = (s: Say) =>
    s === 1
      ? { text: L("Supports", "सहायक"), cls: "text-(--color-good)" }
      : s === -1
        ? { text: L("Obstructs", "बाधक"), cls: "text-(--color-caution)" }
        : { text: L("Neutral", "सामान्य"), cls: "text-(--color-ink-soft)" };

  return (
    <section className="card p-4 sm:p-5">
      <SectionTitle>{title}</SectionTitle>
      <p className={`font-display text-3xl leading-tight ${verdict.cls}`}>{verdict.text}</p>
      <p className="mt-1 text-sm text-(--color-ink-soft)">
        {allNeutral
          ? L("Nothing strong either way", "किसी ओर कोई प्रबल संकेत नहीं")
          : outlook.verdict === "mixed"
            ? L("The signs point different ways", "संकेत अलग-अलग दिशा में हैं")
            : confidence}
      </p>
      <dl className="mt-3 divide-y divide-(--color-line) text-sm">
        {[
          { label: L("Your birth chart", "आपकी जन्म कुंडली"), say: outlook.chart.say },
          { label: L("Your running dasha", "आपकी चल रही दशा"), say: outlook.dasha.say },
          { label: L("Jupiter, Saturn and Rahu in this period", "इस अवधि में गुरु, शनि और राहु"), say: outlook.transit.say },
        ].map((r) => (
          <div key={r.label} className="flex justify-between gap-3 py-2">
            <dt>{r.label}</dt>
            <dd className={`font-semibold ${word(r.say).cls}`}>{word(r.say).text}</dd>
          </div>
        ))}
      </dl>
      {timezone !== undefined && outlook.stretches.length > 1 && (
        <>
          <h3 className="mt-4 text-sm font-semibold">{L("When", "कब")}</h3>
          <ul className="divide-y divide-(--color-line) text-sm">
            {outlook.stretches.map((s) => {
              const c = likelihood(s.lean);
              return (
                <li key={s.startMs} className="flex flex-wrap justify-between gap-x-3 py-2">
                  <span className="tabular-nums">
                    {day(s.startMs)} – {day(s.endMs - 1)}
                  </span>
                  <span className={c ? word(s.lean > 0 ? 1 : -1).cls : "text-(--color-ink-soft)"}>
                    {c
                      ? `${s.lean > 0 ? L("Good", "शुभ") : L("Difficult", "कठिन")}, ${chance[c]}`
                      : L("Quiet", "सामान्य")}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {footer && <div className="mt-3">{footer}</div>}
    </section>
  );
}

"use client";

// Shadbala: which planets have the strength to deliver what they stand for.

import { useMemo } from "react";
import type { Kundli } from "@/lib/astro/types";
import { shadbala, type Graha, type PlanetShadbala } from "@/lib/astro/shadbala";
import { useI18n } from "@/lib/i18n";
import { planetName } from "@/lib/format";
import { Notice, SectionTitle } from "@/components/ui";

const THEMES: Record<Graha, { en: string; hi: string }> = {
  Sun: { en: "confidence, authority and vitality", hi: "आत्मविश्वास, अधिकार और ऊर्जा" },
  Moon: { en: "the mind, emotions and comfort", hi: "मन, भावनाएँ और सुख" },
  Mars: { en: "courage, drive and property", hi: "साहस, पराक्रम और भूमि" },
  Mercury: { en: "speech, study and trade", hi: "वाणी, अध्ययन और व्यापार" },
  Jupiter: { en: "wisdom, guidance and growth", hi: "ज्ञान, मार्गदर्शन और वृद्धि" },
  Venus: { en: "relationships, art and comforts", hi: "संबंध, कला और भोग-विलास" },
  Saturn: { en: "discipline, work and patience", hi: "अनुशासन, कर्म और धैर्य" },
};

export function ShadbalaPanel({ kundli }: { kundli: Kundli }) {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const result = useMemo(() => shadbala(kundli), [kundli]);

  const ranked = [...result.planets].sort((a, b) => a.rank - b.rank);
  const strong = ranked[0];
  const weak = ranked[ranked.length - 1];
  const theme = (g: Graha) => L(THEMES[g].en, THEMES[g].hi);
  // Bars share one scale, with room past the minimum
  const scale = Math.max(1.5, strong.ratio);

  const rows: { label: string; value: (p: PlanetShadbala) => number; sub?: boolean; digits?: number }[] = [
    { label: L("Position (sthana)", "स्थान बल"), value: (p) => p.sthana.total },
    { label: L("Exaltation", "उच्च बल"), value: (p) => p.sthana.uccha, sub: true },
    { label: L("Seven divisions", "सप्तवर्गज"), value: (p) => p.sthana.saptavargaja, sub: true },
    { label: L("Odd or even sign", "युग्मायुग्म"), value: (p) => p.sthana.ojayugma, sub: true },
    { label: L("House type", "केंद्रादि"), value: (p) => p.sthana.kendradi, sub: true },
    { label: L("Decanate", "द्रेष्काण"), value: (p) => p.sthana.drekkana, sub: true },
    { label: L("Direction (dig)", "दिग्बल"), value: (p) => p.dig },
    { label: L("Time (kala)", "काल बल"), value: (p) => p.kala.total },
    { label: L("Day or night", "नतोन्नत"), value: (p) => p.kala.nathonnatha, sub: true },
    { label: L("Lunar fortnight", "पक्ष"), value: (p) => p.kala.paksha, sub: true },
    { label: L("Third of day or night", "त्रिभाग"), value: (p) => p.kala.tribhaga, sub: true },
    { label: L("Year lord", "अब्द"), value: (p) => p.kala.abda, sub: true },
    { label: L("Month lord", "मास"), value: (p) => p.kala.masa, sub: true },
    { label: L("Weekday lord", "वार"), value: (p) => p.kala.vara, sub: true },
    { label: L("Hour lord", "होरा"), value: (p) => p.kala.hora, sub: true },
    { label: L("Declination", "अयन"), value: (p) => p.kala.ayana, sub: true },
    { label: L("Planetary war", "युद्ध"), value: (p) => p.kala.yuddha, sub: true },
    { label: L("Motion (cheshta)", "चेष्टा बल"), value: (p) => p.cheshta },
    { label: L("Natural (naisargika)", "नैसर्गिक बल"), value: (p) => p.naisargika },
    { label: L("Aspects (drik)", "दृग्बल"), value: (p) => p.drik },
    { label: L("Total", "कुल"), value: (p) => p.total },
    { label: L("In rupas", "रूप में"), value: (p) => p.rupas, digits: 2 },
    { label: L("Minimum rupas", "न्यूनतम रूप"), value: (p) => p.requiredRupas },
    { label: L("Ratio to minimum", "न्यूनतम से अनुपात"), value: (p) => p.ratio, digits: 2 },
  ];

  return (
    <section className="card p-4 sm:p-5">
      <SectionTitle>{L("Planetary strength (shadbala)", "ग्रह बल (षड्बल)")}</SectionTitle>

      <p>
        {L(
          `${planetName(strong.planet, lang)} is your strongest planet, so ${theme(strong.planet)} tend to come more readily. ${planetName(weak.planet, lang)} is the weakest${weak.ratio >= 1 ? ", though it still meets its minimum" : ""}, so ${theme(weak.planet)} may ask for more patient effort.`,
          `${planetName(strong.planet, lang)} आपका सबसे बलवान ग्रह है, इसलिए ${theme(strong.planet)} से जुड़े फल अधिक सहज मिलते हैं। ${planetName(weak.planet, lang)} सबसे कम बलवान है${weak.ratio >= 1 ? ", फिर भी अपना न्यूनतम बल पूरा करता है" : ""}, इसलिए ${theme(weak.planet)} में अधिक धैर्य और प्रयास लग सकता है।`
        )}
      </p>
      <p className="mt-2 text-sm text-(--color-ink-soft)">
        {L(
          "Each bar compares a planet's strength with the minimum the classics ask of it. The line marks that minimum. Strength shows how fully a planet can act, not whether its results are good or bad. Rahu and Ketu have no shadbala.",
          "हर पट्टी ग्रह के बल की तुलना शास्त्रों में बताए न्यूनतम बल से करती है। खड़ी रेखा वही न्यूनतम है। बल यह बताता है कि ग्रह कितना असर दे सकता है, यह नहीं कि फल शुभ होगा या अशुभ। राहु और केतु का षड्बल नहीं होता।"
        )}
      </p>

      {result.approximateDayTimes && (
        <div className="mt-3">
          <Notice>
            {L(
              "The Sun did not rise and set on this day at the birth place, so a 6 am to 6 pm day was assumed for the time-based parts.",
              "जन्म स्थान पर उस दिन सूर्योदय-सूर्यास्त नहीं हुआ, इसलिए काल से जुड़े भागों के लिए सुबह 6 से शाम 6 बजे का दिन माना गया है।"
            )}
          </Notice>
        </div>
      )}

      <ul className="mt-4 space-y-3">
        {ranked.map((p) => {
          const enough = p.ratio >= 1;
          return (
            <li key={p.planet}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-medium">
                  {p.rank}. {planetName(p.planet, lang)}
                </span>
                <span className={`text-sm ${enough ? "text-(--color-good)" : "text-(--color-caution)"}`}>
                  {enough ? L("Meets the minimum", "न्यूनतम पूरा") : L("Below the minimum", "न्यूनतम से कम")}
                  {" · "}
                  {Math.round(p.ratio * 100)}%
                </span>
              </div>
              <div aria-hidden className="relative mt-1 h-2.5 rounded-full bg-(--color-surface-3)">
                <div
                  className={`h-full rounded-full ${enough ? "bg-(--color-good)" : "bg-(--color-caution)"}`}
                  style={{ width: `${Math.max(0, Math.min(100, (p.ratio / scale) * 100))}%` }}
                />
                <div
                  className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-(--color-ink)"
                  style={{ left: `${100 / scale}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>

      <details className="mt-5 border-t border-(--color-line) pt-3">
        <summary className="min-h-11 text-sm font-medium">{L("All components", "सभी घटक")}</summary>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm tabular-nums print:min-w-0">
            <thead>
              <tr className="border-b border-(--color-line) text-(--color-ink-soft)">
                <th className="sticky left-0 bg-(--color-surface-2) py-2 pr-2 text-left font-normal">
                  {L("Component", "घटक")}
                </th>
                {result.planets.map((p) => (
                  <th key={p.planet} scope="col" className="px-1.5 py-2 text-right font-normal">
                    {planetName(p.planet, lang)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-b border-(--color-line)/40">
                  <th
                    scope="row"
                    className={`sticky left-0 bg-(--color-surface-2) py-1.5 pr-2 text-left ${
                      row.sub ? "pl-3 font-normal text-(--color-ink-soft)" : "font-semibold"
                    }`}
                  >
                    {row.label}
                  </th>
                  {result.planets.map((p) => (
                    <td key={p.planet} className="px-1.5 py-1.5 text-right">
                      {row.value(p).toFixed(row.digits ?? 1)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-(--color-ink-soft)">
          {L(
            "Values are in shashtiamsas (60 make one rupa) unless marked. Method: Parashara, as worked in B.V. Raman's Graha and Bhava Balas.",
            "जहाँ अलग न लिखा हो, मान षष्ट्यंश में हैं (60 = 1 रूप)। विधि: पराशर, बी.वी. रमन की ग्रह एवं भाव बल पुस्तक के अनुसार।"
          )}
        </p>
      </details>
    </section>
  );
}

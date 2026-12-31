"use client";

// The kundli as a paper document. Hidden on screen; "Print or save PDF"
// prints this instead of the tabbed page.

import type { ComponentType } from "react";
import type { Kundli, StoredProfile } from "@/lib/astro/types";
import type { ChartProps } from "@/components/charts/ChartFrame";
import { YOGA_MEANINGS } from "@/lib/interpret/kb/yogaMeanings";
import { fmtDate, fmtDegInSign, nakshatraName, planetName, signName } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { PanchangCard } from "./PanchangCard";
import { PlanetTable } from "./PlanetTable";
import { AshtakavargaGrid } from "./AshtakavargaGrid";

export function PrintReport({
  kundli,
  profile,
  Chart,
}: {
  kundli: Kundli;
  profile: StoredProfile;
  Chart: ComponentType<ChartProps>;
}) {
  const { t, lang } = useI18n();
  const moon = kundli.planets.find((p) => p.id === "Moon")!;
  const h2 = "mb-2 mt-6 text-lg font-semibold";

  return (
    <article className="hidden print:block">
      <h1 className="text-3xl">{profile.name}</h1>
      <p>
        {t("born")} {profile.localDateTime.replace("T", ", ")}, {profile.place} ({profile.timezone})
      </p>
      <p>
        {t("ascendant")} {signName(kundli.lagna.sign, lang)} {fmtDegInSign(kundli.lagna.degInSign)} · {t("moonSign")}{" "}
        {signName(moon.sign, lang)} · {t("birthNakshatra")} {nakshatraName(moon.nakshatra, lang)} ({moon.pada})
      </p>

      <div className="mt-5 grid grid-cols-2 gap-4">
        <Chart chart={kundli.vargas.D1} lagnaSign={kundli.lagna.sign} title={t("lagnaChart")} />
        <Chart
          chart={kundli.vargas.D9}
          lagnaSign={kundli.vargas.D9.find((v) => v.planet === "Lagna")!.sign}
          title={t("navamsaChart")}
        />
      </div>

      <h2 className={h2}>{t("planetsTab")}</h2>
      <PlanetTable kundli={kundli} />

      <div className="mt-6 break-inside-avoid">
        <PanchangCard
          panchang={kundli.panchang}
          timezone={profile.timezone}
          title={lang === "hi" ? "जन्म का पंचांग" : "Panchang at birth"}
        />
      </div>

      <h2 className={h2}>{lang === "hi" ? "विंशोत्तरी दशा" : "Vimshottari dasha"}</h2>
      <div className="columns-2 gap-6 text-xs">
        {kundli.dasha
          .filter((md) => md.end > kundli.utcMs)
          .map((md) => (
            <div key={md.start} className="mb-3 break-inside-avoid">
              <p className="font-semibold">
                {planetName(md.lord, lang)}: {fmtDate(Math.max(md.start, kundli.utcMs), lang)} – {fmtDate(md.end, lang)}
              </p>
              {md.children
                ?.filter((ad) => ad.end > kundli.utcMs)
                .map((ad) => (
                  <p key={ad.start} className="flex justify-between">
                    <span>{planetName(ad.lord, lang)}</span>
                    <span>{fmtDate(ad.end, lang)}</span>
                  </p>
                ))}
            </div>
          ))}
      </div>

      <h2 className={h2}>{t("yogasTab")}</h2>
      <ul className="space-y-2 text-sm">
        {kundli.yogas.map((y, i) => {
          const kb = YOGA_MEANINGS[y.key];
          return (
            <li key={i} className="break-inside-avoid">
              <strong>{kb ? kb.name[lang] : y.key}</strong>
              {y.cancelledBy?.length ? ` (${lang === "hi" ? "निरस्त" : "cancelled"})` : ""}
              {kb && `. ${kb.meaning[lang]}`}
            </li>
          );
        })}
      </ul>

      <h2 className={h2}>{t("ashtakavargaTab")}</h2>
      <AshtakavargaGrid kundli={kundli} />
    </article>
  );
}

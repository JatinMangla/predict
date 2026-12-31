// Everything calculated about one life area in one period, as text for the
// AI: the verdict it must explain, and the evidence behind it.

import type { Kundli } from "@/lib/astro/types";
import { PLANET_NAMES, SIGN_NAMES } from "@/lib/astro/constants";
import { civilDate, zoneName } from "@/lib/astro/civil";
import { likelihood, vargaEvidence, type Area, type Outlook } from "@/lib/astro/outlook";
import type { PrecisionFunnel } from "@/lib/astro/precisionTiming";
import { ordinal } from "@/lib/interpret/kb/core";

const SAYS = { 1: "supports", 0: "neutral", [-1]: "obstructs" } as const;

export function rashiEvidence(
  kundli: Kundli,
  area: Area,
  funnel: PrecisionFunnel,
  outlook: Outlook,
  toMs: number,
  timezone: string
): string {
  const zone = zoneName(timezone);
  const date = (ms: number) => civilDate(ms, zone);
  const range = (a: number, b: number) => `${date(a)} to ${date(b)}`;
  const { step1, step2, step3, step4 } = funnel;
  const { sav } = kundli.ashtakavarga;

  return [
    `PERIOD: ${range(funnel.scope.fromMs, toMs - 1)}`,
    "",
    `CALCULATED OUTLOOK: ${outlook.verdict.toUpperCase()}, confidence ${outlook.confidence}`,
    `Birth chart ${SAYS[outlook.chart.say]} (${outlook.chart.score}/100); dasha ${SAYS[outlook.dasha.say]} (${outlook.dasha.score}/100); slow transits ${SAYS[outlook.transit.say]} (${outlook.transit.score} on -100 to 100)`,
    "",
    "DATED WINDOWS (calculated; use these dates and likelihoods as they are)",
    ...outlook.stretches.map((s) => {
      const chance = likelihood(s.lean);
      return `${range(s.startMs, s.endMs)}: ${
        chance ? `${s.lean > 0 ? "GOOD results" : "DIFFICULT results"}, likelihood ${chance}` : "nothing marked either way"
      }`;
    }),
    "",
    "BIRTH CHART FOR THIS AREA",
    `For: ${step2.supports.join("; ") || "nothing notable"}`,
    `Against: ${step2.blocks.join("; ") || "nothing notable"}`,
    `Ashtakavarga: ${area.houses.map((h) => `H${h} ${sav[(kundli.lagna.sign + h - 1) % 12]} bindus`).join(", ")} (28+ strong, under 25 weak)`,
    "",
    `DIVISIONAL CHART ${area.varga}${step1.confidence === "low" ? " (birth time is on a boundary: give this little weight)" : ""}`,
    ...vargaEvidence(kundli, area),
    "",
    "DASHA PERIODS IN RANGE (relevance to this area)",
    ...(step3
      .filter((w) => w.startMs < toMs)
      .map(
        (w) =>
          `${range(w.startMs, w.endMs)}: ${[w.mahaLord, w.antarLord, w.pratyantarLord].filter(Boolean).join("-")} ${w.relevance}/100${w.reasons.length ? ` (${w.reasons.join("; ")})` : ""}`
      )),
    "",
    "SLOW TRANSITS IN RANGE",
    ...outlook.stays.map((s) => {
      const j = s.judgement;
      return (
        `${range(s.startMs, s.endMs)}: ${PLANET_NAMES[s.planet].en} transiting ${SIGN_NAMES[s.sign].en}, your ${ordinal(j.houseFromLagna)} house, ` +
        `${s.touches.length ? `reaches H${s.touches.join("/")}` : "does not reach these houses"}, ` +
        `${j.bindus === null ? "" : `${j.bindus} bindus, `}${!s.touches.length ? "no direct effect here" : j.score >= 12 ? "helps" : j.score < -8 ? "hinders" : "neutral"}`
      );
    }),
    "",
    "TRANSITS THAT ACTIVATE THIS AREA",
    ...(step4.length
      ? step4.slice(0, 12).map((w) => `${range(w.startMs, w.endMs)}: ${w.note}${w.bindus === null ? "" : `, ${w.bindus} bindus`}`)
      : ["none"]),
  ].join("\n");
}

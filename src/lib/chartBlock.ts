// The chart as text: what the reading AI is given, and what the checking AI
// compares the reading with.

import type { z } from "zod";
import type { ChartSchema } from "./aiSchema";

type Chart = z.infer<typeof ChartSchema>;

export function chartBlock(k: Chart, title = "NATIVE"): string {
  const planetLines = k.planets
    .map(
      (p) =>
        `${p.name}: ${p.sign} ${p.degree}, house ${p.house}, ${p.dignity}` +
        `${p.retrograde ? ", retrograde" : ""}${p.combust ? ", combust" : ""}` +
        `${p.nakshatra ? `, ${p.nakshatra} nakshatra` : ""}`
    )
    .join("\n");
  return [
    `=== ${title} ===`,
    `${k.gender ?? "person"}, age ${k.ageYears ?? "unknown"}, born ${k.birthDate ?? "unknown"}`,
    ``,
    `=== RASI CHART D1 (Vedic, Lahiri ayanamsa, whole-sign houses) ===`,
    `Ascendant (lagna): ${k.lagna}`,
    planetLines,
    k.moonNakshatra ? `Birth nakshatra (Moon): ${k.moonNakshatra}` : "",
    ``,
    k.houseLords?.length
      ? `=== HOUSE LORDS AND THEIR PLACEMENTS ===\n${k.houseLords.join("\n")}`
      : "",
    ``,
    k.navamsa ? `=== NAVAMSA D9 (marriage, inner strength) ===\n${k.navamsa}` : "",
    k.dasamsa ? `=== DASAMSA D10 (career) ===\n${k.dasamsa}` : "",
    ``,
    `=== VIMSHOTTARI DASHA ===`,
    `Running now: ${k.currentDasha}`,
    k.dashaActivates ?? "",
    k.upcomingDashas?.length
      ? `Upcoming antardashas: ${k.upcomingDashas.join("; ")}`
      : "",
    ``,
    k.transits?.length
      ? `=== CURRENT TRANSITS, JUDGED FROM THIS CHART'S LAGNA ===\n${k.transits.join("\n")}\nSade Sati status: ${k.sadeSati ?? "unknown"}`
      : "",
    ``,
    k.sav ? `=== SARVASHTAKAVARGA (bindus per sign; 28+ strong, <25 weak) ===\n${k.sav}` : "",
    ``,
    k.yogas.length ? `=== YOGAS / DOSHAS ===\n${k.yogas.join("\n")}` : "",
    ``,
    k.yogini || k.charaKarakas || k.shani
      ? `=== CROSS-CHECK SYSTEMS ===\n${[
          k.yogini && `Yogini dasha now: ${k.yogini}`,
          k.charaKarakas && `Jaimini chara karakas: ${k.charaKarakas}`,
          k.shani && `Saturn cycles (Sade Sati / Dhaiya): ${k.shani}`,
        ]
          .filter(Boolean)
          .join("\n")}`
      : "",
    k.shadbala
      ? `=== SHADBALA (strength as a share of the classical minimum; under 100% the planet struggles to deliver) ===\n${k.shadbala}`
      : "",
    k.numerology ? `=== NUMEROLOGY ===\n${k.numerology}` : "",
    k.currentPlace ? `Lives now in: ${k.currentPlace}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

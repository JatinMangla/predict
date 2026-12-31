// The selected day as text for the AI: its panchang, how it stands for this
// person, and the only clock times the plan may use.

import type { Kundli } from "@/lib/astro/types";
import { CHOGHADIYA } from "@/lib/astro/advanced";
import { rulesHouses } from "@/lib/astro/chartJudgement";
import { NAKSHATRA_NAMES, PLANET_NAMES, SIGN_NAMES, VARA_NAMES } from "@/lib/astro/constants";
import { CHOGHADIYA_ADVICE, HORA_ADVICE, type DayPlan } from "@/lib/astro/dayPlan";
import { TARABALA9, TARA_GUIDANCE, personalDayQuality, type CalendarDayInfo } from "@/lib/astro/hinduCalendar";
import { fmtTime, tithiName } from "@/lib/format";
import { ordinal } from "@/lib/interpret/kb/core";

const BLOCK_NAME = { rahu: "Rahu Kaal", yamaganda: "Yamaganda", gulika: "Gulika Kaal" } as const;

export function dayPlanQuestion(
  kundli: Kundli,
  day: CalendarDayInfo,
  plan: DayPlan,
  place: { place: string; timezone: string }
): string {
  const span = (w: { start: number; end: number }) =>
    `${fmtTime(w.start, "en", place.timezone)}-${fmtTime(w.end, "en", place.timezone)}`;
  const moon = kundli.planets.find((p) => p.id === "Moon")!;
  const q = personalDayQuality(day, moon.nakshatra, moon.sign);
  const tara = TARA_GUIDANCE[q.taraIndex];
  const moonHouse = ((day.moonSign - kundli.lagna.sign + 12) % 12) + 1;
  // What a hora's planet means for THIS chart
  const hora = (h: DayPlan["good"][number]["horas"][number]) => {
    const rules = rulesHouses(kundli.lagna.sign, h.lord);
    return `${PLANET_NAMES[h.lord].en} hora ${span(h)} (rules H${rules.join("/")} in this chart; suits ${HORA_ADVICE[h.lord].do.en.toLowerCase()})`;
  };

  return [
    `Make the do-and-don't plan for ONE day: ${VARA_NAMES[day.weekday].en}, ${day.date}${place.place ? `, in ${place.place}` : ""}.`,
    "The dashas and transits in the chart data are those of this date.",
    "",
    "THE DAY",
    `Tithi: ${tithiName(day.tithi, "en")} (${day.paksha}). Nakshatra: ${NAKSHATRA_NAMES[day.nakshatra].en}.`,
    ...(day.festivals.length ? [`Festival: ${day.festivals.map((f) => f.en).join(", ")}`] : []),
    `Moon in ${SIGN_NAMES[day.moonSign].en}: ${ordinal(moonHouse)} house from lagna, ${ordinal(q.chandraHouse)} from the natal Moon (${q.chandraGood ? "supportive" : "weak"}).`,
    `Tarabala: ${TARABALA9[q.taraIndex].name.en}. Traditionally do: ${tara.do.en}. Avoid: ${tara.avoid.en}.`,
    `Day as a whole for this person: ${["go carefully", "mixed", "favourable"][q.quality]}.`,
    "",
    "GOOD WINDOWS (already clear of Rahu Kaal, Yamaganda and Gulika)",
    ...plan.good.map(
      (w) =>
        `${span(w)} ${CHOGHADIYA[w.lord].en} choghadiya: ${CHOGHADIYA_ADVICE[w.lord].do.en}. ${w.horas.map(hora).join("; ")}`
    ),
    plan.abhijit
      ? `${span({ start: plan.abhijit[0], end: plan.abhijit[1] })} Abhijit muhurta`
      : "No Abhijit muhurta on this day (do not state one)",
    "",
    "WINDOWS TO AVOID",
    ...plan.avoid.map((a) =>
      a.why === "choghadiya"
        ? `${span(a)} ${CHOGHADIYA[a.lord!].en} choghadiya: avoid ${CHOGHADIYA_ADVICE[a.lord!].avoid.en}`
        : `${span(a)} ${BLOCK_NAME[a.why]}`
    ),
  ].join("\n");
}

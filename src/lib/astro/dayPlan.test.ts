import { describe, expect, it } from "vitest";
import { buildMonthCalendar, dayTimings } from "./hinduCalendar";
import { CHOGHADIYA } from "./advanced";
import { CHOGHADIYA_ADVICE, HORA_ADVICE, dayPlan } from "./dayPlan";

const DAY = 86400_000;
const PLACES = [
  [28.6139, 77.209, "Asia/Kolkata"],
  [40.7128, -74.006, "America/New_York"],
  [-33.87, 151.2, "Australia/Sydney"],
] as const;

describe("dayPlan", () => {
  it.each(PLACES)("windows at %s, %s are clear, ordered and inside the day", (lat, lon, zone) => {
    // January and a month with a clock change
    for (const month of [0, 2]) {
      for (const day of buildMonthCalendar(2027, month, lat, lon, zone)) {
        const plan = dayPlan(day, day.sunriseMs! + DAY)!;
        const tm = dayTimings(day);
        const blocks = [tm.rahuKaal!, tm.yamaganda!, tm.gulika!];
        expect(plan.good.length).toBeGreaterThan(0);
        for (const [i, w] of plan.good.entries()) {
          expect(CHOGHADIYA[w.lord].quality).toBe("good");
          expect(w.start).toBeGreaterThanOrEqual(day.sunriseMs!);
          expect(w.end).toBeLessThanOrEqual(day.dayEndMs);
          expect(w.end - w.start).toBeGreaterThanOrEqual(15 * 60_000);
          if (i) expect(w.start).toBeGreaterThanOrEqual(plan.good[i - 1].end);
          for (const [a, b] of blocks) expect(w.start >= b || w.end <= a).toBe(true);
          // the horas cover the window; slivers under a minute are left out
          expect(w.horas[0].start - w.start).toBeLessThanOrEqual(60_000);
          expect(w.end - w.horas.at(-1)!.end).toBeLessThanOrEqual(60_000);
          for (let h = 1; h < w.horas.length; h++) expect(w.horas[h].start).toBeCloseTo(w.horas[h - 1].end, -1);
        }
        expect(plan.avoid.filter((a) => a.why !== "choghadiya")).toHaveLength(3);
        for (const a of plan.avoid.filter((x) => x.lord)) expect(CHOGHADIYA[a.lord!].quality).toBe("bad");
        if (day.weekday === 3) expect(plan.abhijit).toBeNull();
        if (plan.abhijit) for (const [a, b] of blocks) expect(plan.abhijit[0] >= b || plan.abhijit[1] <= a).toBe(true);
      }
    }
  });

  it("has nothing to say where the Sun does not rise", () => {
    const polar = buildMonthCalendar(2026, 11, 78.2, 15.6, "Arctic/Longyearbyen")[20];
    expect(dayPlan(polar, polar.dayEndMs)).toBeNull();
  });

  it("advises on every lord in both languages", () => {
    for (const lord of ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"] as const) {
      for (const a of [CHOGHADIYA_ADVICE[lord], HORA_ADVICE[lord]]) {
        for (const text of [a.do.en, a.do.hi, a.avoid.en, a.avoid.hi]) expect(text.length).toBeGreaterThan(3);
      }
    }
  });
});

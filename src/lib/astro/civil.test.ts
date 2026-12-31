// Civil days in a zone, DST birth-time issues, panchang end times, moonrise.

import { describe, it, expect } from "vitest";
import { civilMidnight, civilDate } from "./civil";
import { birthTimeIssue } from "./kundli";
import { panchangEnds, moonRiseSet } from "./panchang";
import { buildMonthCalendar } from "./hinduCalendar";
import { siderealLongitude } from "./ephemeris";
import { norm360 } from "./constants";

const HOUR = 3600 * 1000;

describe("civil days", () => {
  it("a DST day is 23 or 25 hours long", () => {
    const span = (m: number, d: number) =>
      (civilMidnight(2026, m, d, "America/New_York", 1) - civilMidnight(2026, m, d, "America/New_York")) / HOUR;
    expect(span(3, 8)).toBe(23);
    expect(span(11, 1)).toBe(25);
  });

  it("the month grid follows the place's own midnights across DST", () => {
    const march = buildMonthCalendar(2026, 2, 40.7128, -74.006, "America/New_York");
    expect(march).toHaveLength(31);
    for (const d of march) {
      expect(civilDate(d.dayStartMs, "America/New_York")).toBe(d.date);
      expect(civilDate(d.sunriseMs!, "America/New_York")).toBe(d.date);
      expect(civilDate(d.sunsetMs!, "America/New_York")).toBe(d.date);
    }
    expect((march[7].dayEndMs - march[7].dayStartMs) / HOUR).toBe(23);
  });
});

describe("birthTimeIssue", () => {
  it("flags skipped and repeated wall-clock times", () => {
    expect(birthTimeIssue("2026-03-08T02:30", "America/New_York")).toBe("gap");
    expect(birthTimeIssue("2026-11-01T01:30", "America/New_York")).toBe("ambiguous");
    expect(birthTimeIssue("2026-06-01T12:00", "America/New_York")).toBeNull();
    expect(birthTimeIssue("1995-08-15T14:30", "Asia/Kolkata")).toBeNull();
  });
});

describe("panchangEnds", () => {
  const moon = (t: number) => siderealLongitude("Moon", t);
  const sun = (t: number) => siderealLongitude("Sun", t);
  const limbs = {
    tithiEnd: (t: number) => Math.floor(norm360(moon(t) - sun(t)) / 12),
    nakshatraEnd: (t: number) => Math.floor(moon(t) / (360 / 27)),
    yogaEnd: (t: number) => Math.floor(norm360(moon(t) + sun(t)) / (360 / 27)),
    karanaEnd: (t: number) => Math.floor(norm360(moon(t) - sun(t)) / 6),
  };

  it("each limb changes within a minute of its reported end", () => {
    // 60 instants, ~6 days apart, spanning the 360° wrap of every angle
    for (let i = 0; i < 60; i++) {
      const t = Date.UTC(2026, 0, 1) + i * 6.1 * 86400 * 1000;
      const ends = panchangEnds(t);
      for (const key of Object.keys(limbs) as (keyof typeof limbs)[]) {
        const end = ends[key];
        expect(end).toBeGreaterThan(t - 60_000);
        expect(limbs[key](end - 60_000)).not.toBe(limbs[key](end + 60_000));
      }
    }
  });
});

describe("moonRiseSet", () => {
  it("returns times inside the civil day, and none when the Moon skips it", () => {
    const zone = "Asia/Kolkata";
    let missing = 0;
    for (let d = 0; d < 30; d++) {
      const start = civilMidnight(2026, 1, 1, zone, d);
      const r = moonRiseSet(start, 28.6139, 77.209);
      for (const t of [r.moonrise, r.moonset]) {
        if (t === undefined) missing++;
        else {
          expect(t).toBeGreaterThanOrEqual(start);
          expect(t).toBeLessThan(start + 24 * HOUR);
        }
      }
    }
    expect(missing).toBeGreaterThanOrEqual(1);
    expect(missing).toBeLessThanOrEqual(3);
  });
});

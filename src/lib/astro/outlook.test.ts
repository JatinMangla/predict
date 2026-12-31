import { describe, expect, it } from "vitest";
import { computeKundli } from "./kundli";
import { CATEGORIES } from "@/lib/interpret/categories";
import { runPrecisionFunnel, type PrecisionFunnel } from "./precisionTiming";
import { areaOutlook, likelihood, slowStays, vargaEvidence } from "./outlook";
import { siderealLongitude } from "./ephemeris";

const k = computeKundli({
  name: "T", gender: "female", localDateTime: "1995-08-15T14:30", timezone: "Asia/Kolkata",
  latitude: 28.61, longitude: 77.21, place: "Delhi",
});
const from = Date.UTC(2026, 11, 31);
const to = from + 365 * 86_400_000;
const career = CATEGORIES[0];

describe("slowStays", () => {
  it("covers the period without gaps, one sign at a time", () => {
    const stays = slowStays(k, career.houses, from, to);
    for (const p of ["Jupiter", "Saturn", "Rahu"] as const) {
      const own = stays.filter((s) => s.planet === p);
      expect([own[0].startMs, own.at(-1)!.endMs]).toEqual([from, to]);
      own.forEach((s, i) => {
        if (i) expect(s.startMs).toBe(own[i - 1].endMs);
        const mid = (s.startMs + s.endMs) / 2;
        expect(Math.floor(siderealLongitude(p, mid) / 30)).toBe(s.sign);
      });
    }
    // Jupiter retreats into Cancer in January 2027 and returns to Leo in June
    expect(stays.filter((s) => s.planet === "Jupiter").map((s) => s.sign).slice(0, 3)).toEqual([4, 3, 4]);
  });
});

describe("areaOutlook", () => {
  const funnel = (kind: "monthly" | "yearly") =>
    runPrecisionFunnel(k, career.houses, career.karakas, { kind, fromMs: from, days: kind === "yearly" ? 365 : 30 }, "Asia/Kolkata");
  const withScores = (promise: number, relevance: number): PrecisionFunnel => {
    const f = funnel("monthly");
    return { ...f, step2: { ...f.step2, score: promise }, step3: f.step3.map((w) => ({ ...w, relevance })) };
  };
  const end = from + 30 * 86_400_000;

  it("follows the balance, and is sure only when all three agree", () => {
    const good = areaOutlook(k, career, withScores(80, 80), end);
    const bad = areaOutlook(k, career, withScores(20, 5), end);
    const split = areaOutlook(k, career, withScores(80, 5), end);
    expect([good.chart.say, good.dasha.say, bad.chart.say, bad.dasha.say]).toEqual([1, 1, -1, -1]);
    expect([good.verdict, bad.verdict]).toEqual(["favourable", "unfavourable"]);
    // chart and dasha cancel out: only the transits are left to decide
    expect(split.confidence).toBe("low");
    expect(split.verdict).toBe({ 1: "favourable", 0: "mixed", [-1]: "unfavourable" }[split.transit.say]);
    for (const o of [good, bad, split]) {
      const sum = Math.abs(o.chart.say + o.dasha.say + o.transit.say);
      expect(o.confidence).toBe(sum === 3 ? "high" : sum === 2 ? "medium" : "low");
    }
  });

  it("cuts the year into dated stretches without gaps", () => {
    for (const c of CATEGORIES) {
      const f = runPrecisionFunnel(k, c.houses, c.karakas, { kind: "yearly", fromMs: from, days: 365 }, "Asia/Kolkata");
      const o = areaOutlook(k, c, f, to);
      expect([o.stretches[0].startMs, o.stretches.at(-1)!.endMs]).toEqual([from, to]);
      o.stretches.forEach((s, i) => {
        if (i) expect(s.startMs).toBe(o.stretches[i - 1].endMs);
        expect(Math.abs(s.lean - o.chart.say)).toBeLessThanOrEqual(2);
      });
    }
    expect([3, -3, 2, 1, 0].map(likelihood)).toEqual(["high", "high", "medium", "low", null]);
  });

  it("ignores dasha periods outside the year", () => {
    const f = funnel("yearly");
    const later = { ...f.step3[0], startMs: to + 1, endMs: to + 9e10, relevance: 100 };
    expect(areaOutlook(k, career, { ...f, step3: [...f.step3, later] }, to).dasha).toEqual(areaOutlook(k, career, f, to).dasha);
  });
});

describe("vargaEvidence", () => {
  it("reads the right divisional chart for every area", () => {
    for (const c of CATEGORIES) {
      const lines = vargaEvidence(k, c);
      expect(lines[0]).toContain(c.varga);
      expect(lines.length).toBeGreaterThan(c.karakas.length);
      expect(lines.join()).not.toMatch(/undefined|NaN/);
    }
  });
});

import { describe, it, expect } from "vitest";
import { computeKundli } from "@/lib/astro/kundli";
import { planetReading, currentDashaReading } from "./reading";

const kundli = computeKundli({
  name: "Test Person",
  gender: "male",
  localDateTime: "1995-08-15T14:30",
  timezone: "Asia/Kolkata",
  latitude: 28.6139,
  longitude: 77.209,
  place: "New Delhi",
});

const NOW = Date.UTC(2026, 6, 10);

describe("readings", () => {
  it("produces bilingual planet readings for all 9 planets", () => {
    for (const p of kundli.planets) {
      const r = planetReading(p);
      expect(r.en.length).toBeGreaterThan(40);
      expect(r.hi.length).toBeGreaterThan(20);
    }
  });
  it("produces a dasha reading", () => {
    const r = currentDashaReading(kundli, NOW);
    expect(r.en).toContain("mahadasha");
  });
});

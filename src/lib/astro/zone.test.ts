import { describe, expect, it } from "vitest";
import { DateTime, IANAZone } from "luxon";
import { parseWall, wallIssue, wallToUtc, zoneOffset } from "./zone";

const ZONES = [
  "Asia/Kolkata", "Asia/Kathmandu", "Europe/London", "America/New_York", "America/Sao_Paulo",
  "Australia/Lord_Howe", "Pacific/Apia", "Pacific/Chatham", "Africa/Casablanca", "UTC",
];

describe("zone arithmetic agrees with luxon", () => {
  it.each(ZONES)("%s, 1900–2040", (zone) => {
    const tz = IANAZone.create(zone);
    // about 2,000 instants at an odd step, so every hour and season is hit
    for (let t = Date.UTC(1900, 0, 1); t < Date.UTC(2040, 0, 1); t += 2_210_437_000) {
      expect(zoneOffset(zone, t)).toBeCloseTo(tz.offset(t), 6);
      const wall = Math.floor(t / 60000) * 60000;
      if (wallIssue(zone, wall)) continue;
      const iso = new Date(wall).toISOString().slice(0, 16);
      expect(parseWall(iso)).toBe(wall);
      expect(wallToUtc(zone, wall)).toBe(DateTime.fromISO(iso, { zone }).toMillis());
    }
  });

  it("covers every hour around clock changes", () => {
    for (const [zone, day] of [["America/New_York", "2024-03-10"], ["America/New_York", "2024-11-03"], ["Europe/London", "1972-03-19"], ["Australia/Lord_Howe", "2024-04-07"], ["America/Sao_Paulo", "2018-11-04"]]) {
      const start = parseWall(`${day}T00:00`)! - 12 * 3600_000;
      for (let w = start; w < start + 48 * 3600_000; w += 15 * 60_000) {
        const issue = wallIssue(zone, w);
        const at = wallToUtc(zone, w);
        const back = at + zoneOffset(zone, at) * 60_000;
        if (issue === "gap") expect(back).toBeGreaterThan(w);
        else expect(back).toBe(w);
        if (issue === "ambiguous") {
          // the first of the two: an hour (or half) later reads the same clock
          const later = DateTime.fromMillis(at, { zone }).getPossibleOffsets().map((d) => d.toMillis());
          expect(at).toBe(Math.min(...later));
        }
      }
    }
  });

  it("rejects dates that do not exist", () => {
    expect(parseWall("2023-02-29T10:00")).toBeNull();
    expect(parseWall("2024-02-29T10:00")).not.toBeNull();
    expect(parseWall("2024-01-01T24:10")).toBeNull();
    expect(parseWall("2024-01-01")).toBeNull();
  });
});

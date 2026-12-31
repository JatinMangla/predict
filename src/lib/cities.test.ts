import { describe, expect, it } from "vitest";
import cities from "@/data/cities.json";
import { cityAt, distanceKm, type CityRow } from "./cities";
import { cleanKey } from "./geminiKey";
import { isKeyRefusal, looksLikeKey } from "./geminiApi";

const rows = cities as unknown as CityRow[];

describe("naming a position", () => {
  it("measures distance, across the date line too", () => {
    expect(distanceKm(28.61, 77.21, 19.07, 72.88)).toBeGreaterThan(1130);
    expect(distanceKm(28.61, 77.21, 19.07, 72.88)).toBeLessThan(1170);
    expect(distanceKm(0, 179.9, 0, -179.9)).toBeLessThan(25);
  });
  it.each([
    [28.63, 77.22, "IN", "Asia/Kolkata"],
    [51.51, -0.13, "GB", "Europe/London"],
    [40.73, -73.99, "US", "America/New_York"],
  ])("%s, %s is in %s", (lat, lon, country, zone) => {
    const hit = cityAt(rows, lat, lon)!;
    expect(hit.km).toBeLessThan(16);
    expect(hit.city[2]).toBe(country);
    expect(hit.city[5]).toBe(zone);
    expect(hit.city[6]).toBeGreaterThan(1_000_000);
  });
});

describe("Gemini key handling", () => {
  const key = "AIzaSyTestTestTestTestTestTestTestTest0";
  it("undoes copy-and-paste damage", () => {
    expect(cleanKey(`  "${key}"\n`)).toBe(key);
    expect(cleanKey(`${key.slice(0, 10)}\u200b\n${key.slice(10)}`)).toBe(key);
    expect(looksLikeKey(cleanKey(` ${key} `))).toBe(true);
    expect(looksLikeKey("short")).toBe(false);
  });
  it("tells a refused key from a failed request", () => {
    expect(isKeyRefusal(400, '{"reason":"API_KEY_INVALID"}')).toBe(true);
    expect(isKeyRefusal(403, "")).toBe(true);
    expect(isKeyRefusal(400, "bad argument")).toBe(false);
    expect(isKeyRefusal(500, "")).toBe(false);
  });
});

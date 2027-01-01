import { describe, expect, it } from "vitest";
import { isPrivateSetting, parseBackup, remapReading, remapReadingKey } from "./backup";

const profile = {
  id: 3,
  name: "Asha",
  gender: "female",
  localDateTime: "1995-08-15T14:30",
  timezone: "Asia/Kolkata",
  latitude: 28.61,
  longitude: 77.21,
  place: "Delhi, IN",
  createdAt: 1,
};
const answer = { profileId: 3, question: "q", answer: "a", source: "ai", createdAt: 2 };

describe("parseBackup", () => {
  it("accepts the old version 1 format", () => {
    const p = parseBackup({ version: 1, profiles: [profile], qaHistory: [{ id: 9, ...answer }] });
    expect(p.problems).toEqual([]);
    expect(p.profiles[0].updatedAt).toBe(1);
    expect(p.qaHistory).toHaveLength(1);
    expect(p.readings).toEqual([]);
    expect(p.settings).toEqual([]);
  });

  it("reports each bad row and keeps the good ones", () => {
    const p = parseBackup({
      version: 2,
      profiles: [profile, { ...profile, latitude: "28" }, null],
      qaHistory: [{ ...answer, source: "other" }],
    });
    expect(p.profiles).toHaveLength(1);
    expect(p.problems.map((x) => [x.table, x.row])).toEqual([
      ["profiles", 2],
      ["profiles", 3],
      ["qaHistory", 1],
    ]);
  });

  it("carries the prediction journal", () => {
    const row = { profileId: 3, text: "A raise", source: "app", start: "2027-01-01", end: "2027-02-01", createdAt: 5, result: "yes" };
    const p = parseBackup({ version: 2, profiles: [profile], predictions: [row, { ...row, end: "soon" }] });
    expect(p.predictions).toEqual([row]);
    expect(p.problems.map((x) => x.table)).toEqual(["predictions"]);
  });

  it("drops API keys from settings", () => {
    const p = parseBackup({
      profiles: [],
      settings: [
        { key: "geminiKey", value: "secret" },
        { key: "chartStyle", value: "south" },
      ],
    });
    expect(p.settings.map((s) => s.key)).toEqual(["chartStyle"]);
    expect(isPrivateSetting("geminiKey")).toBe(true);
    expect(isPrivateSetting("currentPlace")).toBe(false);
  });

  it("rejects files that are not backups, or are from a newer app", () => {
    for (const bad of [null, [], { profiles: 1 }, { profiles: [], qaHistory: {} }]) {
      expect(() => parseBackup(bad)).toThrow("not-a-backup");
    }
    expect(() => parseBackup({ version: 99, profiles: [] })).toThrow("newer-version");
  });
});

describe("reading ids", () => {
  const ids = new Map([
    [3, 12],
    [5, 4],
  ]);

  it("remaps one or two ids and leaves the rest of the key", () => {
    expect(remapReadingKey("rashi:3:career:2026-12-01:en", ids)).toBe("rashi:12:career:2026-12-01:en");
    expect(remapReadingKey("match:5-3:en", ids)).toBe("match:4-12:en");
  });

  it("refuses unknown ids and unknown shapes", () => {
    expect(remapReadingKey("rashi:7:career", ids)).toBeNull();
    expect(remapReadingKey("match:3-7:en", ids)).toBeNull();
    expect(remapReadingKey("rashi", ids)).toBeNull();
  });

  it("moves the reading's profile list with its key", () => {
    const r = { key: "match:3-5:en", profileIds: [3, 5], version: "1-1", answer: "a", provider: "claude", createdAt: 1 };
    expect(remapReading(r, ids)).toMatchObject({ key: "match:12-4:en", profileIds: [12, 4] });
    expect(remapReading({ ...r, profileIds: [3, 8] }, ids)).toBeNull();
  });
});

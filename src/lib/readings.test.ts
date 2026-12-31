import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReadingRecord } from "./db";

const store = new Map<string, ReadingRecord>();
vi.mock("./db", () => ({
  db: {
    readings: {
      get: async (k: string) => store.get(k),
      put: async (r: ReadingRecord) => void store.set(r.key, r),
    },
  },
}));

import { loadReading, readingKey, readingVersion, saveReading, textHash } from "./readings";

beforeEach(() => store.clear());

describe("readingKey", () => {
  it("formats one profile", () => {
    expect(readingKey("rashi", 12, "career", "monthly", "2026-12-01", "en")).toBe(
      "rashi:12:career:monthly:2026-12-01:en"
    );
  });
  it("keeps the order of two profiles", () => {
    expect(readingKey("match", [3, 7], "en")).toBe("match:3-7:en");
    expect(readingKey("match", [7, 3], "en")).toBe("match:7-3:en");
  });
});

describe("saved readings", () => {
  const rec = (version: string): ReadingRecord => ({
    key: "rashi:1:en",
    profileIds: [1],
    version,
    answer: "a",
    provider: "gemini",
    createdAt: 1,
  });

  it("joins updatedAt values", () => {
    expect(readingVersion([{ updatedAt: 5 }])).toBe("5");
    expect(readingVersion([{ updatedAt: 5 }, { updatedAt: 9 }])).toBe("5-9");
  });
  it("returns a reading of the same version", async () => {
    await saveReading(rec("5"));
    expect((await loadReading("rashi:1:en", "5"))?.answer).toBe("a");
  });
  it("treats a version mismatch or unknown key as absent", async () => {
    await saveReading(rec("5"));
    expect(await loadReading("rashi:1:en", "6")).toBeNull();
    expect(await loadReading("rashi:2:en", "5")).toBeNull();
  });
  it("hashes different text differently", () => {
    expect(textHash("abc")).toBe(textHash("abc"));
    expect(textHash("abc")).not.toBe(textHash("abd"));
  });
});

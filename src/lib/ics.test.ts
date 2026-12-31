import { describe, expect, it } from "vitest";
import { buildIcs, escapeText, foldLine, icsUid } from "./ics";

const NOW = Date.UTC(2026, 11, 31, 6, 30, 15, 250);
const octets = (s: string) => new TextEncoder().encode(s).length;
const unfold = (s: string) => s.replace(/\r\n /g, "");

describe("foldLine", () => {
  it("leaves a 75-octet line alone and folds a 76-octet one", () => {
    expect(foldLine("a".repeat(75))).toBe("a".repeat(75));
    expect(foldLine("a".repeat(76))).toBe("a".repeat(75) + "\r\n a");
  });

  it("counts octets, not characters, and never splits a character", () => {
    const line = "SUMMARY:" + "दिवाली (लक्ष्मी पूजा) 🪔 ".repeat(12);
    const folded = foldLine(line);
    for (const part of folded.split("\r\n")) {
      expect(octets(part)).toBeLessThanOrEqual(75);
      // a split surrogate pair or UTF-8 sequence would not round-trip
      expect(new TextDecoder().decode(new TextEncoder().encode(part))).toBe(part);
    }
    expect(unfold(folded)).toBe(line);
  });
});

describe("escapeText", () => {
  it("escapes backslash, semicolon, comma and newlines", () => {
    expect(escapeText("a\\b; c, d\r\ne\nf")).toBe("a\\\\b\\; c\\, d\\ne\\nf");
  });
});

describe("icsUid", () => {
  it("is stable, ASCII and distinct for names in any script", () => {
    expect(icsUid("festival", "2026-11-08", "Diwali")).toBe(icsUid("festival", "2026-11-08", "Diwali"));
    const a = icsUid("festival", "2026-11-08", "दिवाली");
    const b = icsUid("festival", "2026-11-08", "होली");
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[a-z0-9.-]+@kundli-predict$/);
  });
});

describe("buildIcs", () => {
  const ics = buildIcs(
    [
      { uid: "a@x", summary: "Year end", date: "2026-12-31", description: "one, two" },
      { uid: "b@x", summary: "Rahu Kaal", start: Date.UTC(2027, 0, 1, 4, 5), end: Date.UTC(2027, 0, 1, 5, 35) },
    ],
    { now: NOW, name: "Panchang" }
  );

  it("uses CRLF only and ends with one", () => {
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });

  it("writes all-day events as dates with an exclusive end", () => {
    expect(ics).toContain("DTSTART;VALUE=DATE:20261231\r\n");
    expect(ics).toContain("DTEND;VALUE=DATE:20270101\r\n");
  });

  it("writes timed events in UTC and stamps every event", () => {
    expect(ics).toContain("DTSTART:20270101T040500Z\r\n");
    expect(ics).toContain("DTEND:20270101T053500Z\r\n");
    expect(ics.match(/DTSTAMP:20261231T063015Z/g)).toHaveLength(2);
    expect(ics).toContain("DESCRIPTION:one\\, two\r\n");
  });
});

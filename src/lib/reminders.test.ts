import { describe, expect, it } from "vitest";
import { computeKundli } from "./astro/kundli";
import { buildIcs } from "./ics";
import { buildReminders, parseReminders, reminderEvents, REMINDER_DAYS } from "./reminders";

const birth = { name: "Asha", gender: "female", localDateTime: "1995-08-15T14:30", timezone: "Asia/Kolkata", latitude: 28.61, longitude: 77.21, place: "Delhi" } as const;
const kundli = computeKundli({ ...birth });
const make = (timezone: string, latitude: number, longitude: number, from: number, lang: "en" | "hi" = "en") =>
  buildReminders({ kundli, profileId: 4, name: "Asha", place: { place: "", latitude, longitude, timezone }, time: "07:00", lang, from });

describe("buildReminders", () => {
  it("gives thirty mornings at the chosen wall-clock time, across a clock change", () => {
    const from = Date.UTC(2027, 1, 25, 18);
    const list = make("America/New_York", 40.71, -74.0, from);
    expect(list).toHaveLength(REMINDER_DAYS);
    const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit" });
    for (const r of list) expect(clock.format(r.at)).toBe("07:00");
    expect(list[0].at).toBeGreaterThan(from);
    expect(new Set(list.map((r) => r.id)).size).toBe(REMINDER_DAYS);
    expect(list.every((r) => r.url === "/guide/4" && /Rahu Kaal/.test(r.body))).toBe(true);
  });
  it("skips this morning once it has passed", () => {
    const sevenInDelhi = Date.UTC(2027, 0, 5, 1, 30);
    expect(make("Asia/Kolkata", 28.61, 77.21, sevenInDelhi - 1)[0].id).toBe("day:4:2027-01-05");
    expect(make("Asia/Kolkata", 28.61, 77.21, sevenInDelhi)[0].id).toBe("day:4:2027-01-06");
  });
  it("works where the Sun does not rise, and in Hindi", () => {
    const polar = make("Arctic/Longyearbyen", 78.2, 15.6, Date.UTC(2026, 11, 1), "hi");
    expect(polar).toHaveLength(REMINDER_DAYS);
    expect(polar[0].body).not.toMatch(/undefined|Invalid|NaN/);
  });
  it("turns into calendar events that ring and do not block time", () => {
    const ics = buildIcs(reminderEvents(make("Asia/Kolkata", 28.61, 77.21, Date.UTC(2027, 0, 5))), { now: 0 });
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(REMINDER_DAYS);
    expect(ics).toMatch(/TRIGGER:PT0S\r\nEND:VALARM\r\nEND:VEVENT/);
    expect(ics.match(/TRANSP:TRANSPARENT/g)).toHaveLength(REMINDER_DAYS);
  });
});

it("reads settings defensively", () => {
  expect(parseReminders(undefined)).toEqual({ enabled: false, profileId: null, time: "07:00" });
  expect(parseReminders('{"enabled":true,"profileId":3,"time":"25:99"}')).toEqual({ enabled: true, profileId: 3, time: "07:00" });
  expect(parseReminders('{"enabled":true,"profileId":3,"time":"06:30"}').time).toBe("06:30");
});

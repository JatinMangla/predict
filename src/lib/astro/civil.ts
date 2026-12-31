// Civil (wall-clock) calendar days in an IANA time zone. An empty or unknown
// zone means the device zone. Days are stepped on the calendar, never by
// adding 24 hours, so DST days of 23 or 25 hours come out right.

import { isValidZone, wallToUtc, zoneOffset } from "./zone";

const MIN = 60_000;

export function zoneName(timeZone: string): string {
  if (isValidZone(timeZone)) return timeZone;
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

/** First instant of the civil day `offset` days after year-month-day */
export function civilMidnight(
  year: number,
  month: number, // 1–12
  day: number,
  zone: string,
  offset = 0
): number {
  return wallToUtc(zone, Date.UTC(year, month - 1, day + offset));
}

/** "yyyy-mm-dd" of the civil day containing an instant */
export function civilDate(ms: number, zone: string): string {
  return new Date(ms + zoneOffset(zone, ms) * MIN).toISOString().slice(0, 10);
}

/** The instant `days` civil days later, keeping the wall-clock time */
export function addCivilDays(ms: number, days: number, zone: string): number {
  return wallToUtc(zone, ms + zoneOffset(zone, ms) * MIN + days * 86_400_000);
}

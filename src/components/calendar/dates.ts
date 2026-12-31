// Civil dates in a place's IANA zone. Days are passed around as y/m/d
// numbers (month 0-11) so the viewer's own zone never shifts them.

import { fmtTime } from "@/lib/format";
import type { Lang } from "@/lib/i18n";

export interface Ymd {
  year: number;
  /** 0–11 */
  month: number;
  day: number;
}

export const DAY_MS = 86400 * 1000;

/** The zone if the runtime knows it, else the device's own */
export function safeZone(timeZone: string | undefined): string {
  if (timeZone) {
    try {
      new Intl.DateTimeFormat("en", { timeZone });
      return timeZone;
    } catch {
      // unknown zone name in saved data
    }
  }
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function ymdInZone(ms: number, timeZone: string): Ymd {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(ms);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return { year: get("year"), month: get("month") - 1, day: get("day") };
}

/** Normalises overflow: day 32 of December is 1 January */
export function shiftDays({ year, month, day }: Ymd, by: number): Ymd {
  const d = new Date(Date.UTC(year, month, day + by));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate() };
}

export function isoDate({ year, month, day }: Ymd): string {
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
}

export const sameDay = (a: Ymd, b: Ymd) => a.year === b.year && a.month === b.month && a.day === b.day;

export function fmtYmd({ year, month, day }: Ymd, lang: Lang, opts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", { ...opts, timeZone: "UTC" }).format(
    Date.UTC(year, month, day, 12)
  );
}

/** Clock time, with the date added when it falls outside the given day */
export function fmtClockOn(ms: number, day: Ymd, lang: Lang, timeZone: string): string {
  const time = fmtTime(ms, lang, timeZone);
  const on = ymdInZone(ms, timeZone);
  return sameDay(on, day) ? time : `${time}, ${fmtYmd(on, lang, { day: "numeric", month: "short" })}`;
}

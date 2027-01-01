// Daily reminders without a server. The next 30 mornings are worked out on
// this device and handed to the service worker, which shows each when its
// time comes: on any visit, and in the background where the browser allows
// it. The same mornings can go to the phone's own calendar with an alarm.

import { dayPlan } from "./astro/dayPlan";
import { CHOGHADIYA } from "./astro/advanced";
import { riseSetAfter } from "./astro/ephemeris";
import { civilDate, zoneName } from "./astro/civil";
import { wallToUtc, parseWall } from "./astro/zone";
import { buildMonthCalendar, dayTimings, personalDayQuality } from "./astro/hinduCalendar";
import type { Kundli } from "./astro/types";
import { fmtTime } from "./format";
import type { PredictionRecord } from "./journal";
import { icsUid, type IcsEvent } from "./ics";
import type { Lang } from "./i18n";
import type { Place } from "./place";

export interface ReminderSettings {
  enabled: boolean;
  profileId: number | null;
  /** "HH:mm" at the place */
  time: string;
}

export const DEFAULT_REMINDERS: ReminderSettings = { enabled: false, profileId: null, time: "07:00" };
export const REMINDER_SETTING = "reminders";
export const REMINDER_DAYS = 30;

export function parseReminders(raw: string | undefined): ReminderSettings {
  try {
    const r = JSON.parse(raw ?? "") as Partial<ReminderSettings>;
    return {
      enabled: r.enabled === true,
      profileId: Number.isInteger(r.profileId) ? r.profileId! : null,
      time: /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time ?? "") ? r.time! : DEFAULT_REMINDERS.time,
    };
  } catch {
    return DEFAULT_REMINDERS;
  }
}

export interface Reminder {
  /** stable per day, so none is shown twice */
  id: string;
  at: number;
  title: string;
  body: string;
  url: string;
}

export function buildReminders({
  kundli,
  profileId,
  name,
  place,
  time,
  lang,
  from,
  predictions = [],
}: {
  kundli: Kundli;
  profileId: number;
  name: string;
  place: Place;
  time: string;
  lang: Lang;
  /** now; earlier mornings are left out */
  from: number;
  predictions?: PredictionRecord[];
}): Reminder[] {
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const zone = zoneName(place.timezone);
  const moon = kundli.planets.find((p) => p.id === "Moon")!;
  const [year, month] = civilDate(from, zone).split("-").map(Number);
  const days = [0, 1, 2].flatMap((i) => {
    const first = new Date(Date.UTC(year, month - 1 + i, 1));
    return buildMonthCalendar(first.getUTCFullYear(), first.getUTCMonth(), place.latitude, place.longitude, place.timezone);
  });
  const clock = (ms: number) => fmtTime(ms, lang, zone);
  const out: Reminder[] = [];

  for (const d of days) {
    const at = wallToUtc(zone, parseWall(`${d.date}T${time}`)!);
    if (at <= from) continue;
    if (out.length >= REMINDER_DAYS) break;
    const q = personalDayQuality(d, moon.nakshatra, moon.sign).quality;
    const nextSunrise =
      riseSetAfter("Sun", 1, d.dayEndMs, place.latitude, place.longitude, 1.1) ?? (d.sunriseMs ?? d.refMs) + 86_400_000;
    // the first good stretch still ahead at reminder time
    const good = dayPlan(d, nextSunrise)?.good.find((w) => w.end > at + 15 * 60_000);
    const rahu = dayTimings(d).rahuKaal;
    const ended = predictions.filter((p) => !p.result && p.end < d.date && p.end >= previous(d.date));
    const parts = [
      ...d.festivals.slice(0, 2).map((f) => f[lang]),
      good && L(`Good: ${clock(good.start)} to ${clock(good.end)} (${CHOGHADIYA[good.lord].en})`, `शुभ: ${clock(good.start)} से ${clock(good.end)} (${CHOGHADIYA[good.lord].hi})`),
      rahu && L(`Rahu Kaal: ${clock(rahu[0])} to ${clock(rahu[1])}`, `राहु काल: ${clock(rahu[0])} से ${clock(rahu[1])}`),
      ended.length > 0 && L("A prediction in your journal is ready to check", "डायरी की एक भविष्यवाणी जाँचने के लिए तैयार है"),
    ].filter(Boolean);
    out.push({
      id: `day:${profileId}:${d.date}`,
      at,
      title: `${name}: ${[L("go carefully today", "आज सावधानी रखें"), L("a mixed day", "मिश्रित दिन"), L("a favourable day", "अनुकूल दिन")][q]}`,
      body: parts.join(". "),
      url: `/guide/${profileId}`,
    });
  }
  return out;
}

function previous(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/** The same mornings as calendar events that ring by themselves */
export function reminderEvents(list: Reminder[]): IcsEvent[] {
  return list.map((r) => ({
    uid: icsUid("reminder", r.id),
    start: r.at,
    end: r.at + 10 * 60_000,
    summary: r.title,
    description: r.body,
    alarm: true,
    free: true,
  }));
}

// Turns calendar days into iCalendar events. A year is built one month at a
// time, handing the main thread back in between so the page stays responsive.

import { buildMonthCalendar, dayTimings, personalDayQuality } from "@/lib/astro/hinduCalendar";
import { icsUid, type IcsEvent } from "@/lib/ics";
import type { Place } from "@/lib/place";
import type { Lang } from "@/lib/i18n";
import type { Personal } from "./DayDetails";
import { shiftDays, type Ymd } from "./dates";

export interface ExportChoice {
  festivals: boolean;
  rahuKaal: boolean;
  goodDays: boolean;
}

export async function calendarEvents({
  from,
  months,
  notBefore,
  place,
  lang,
  choice,
  personal,
  onProgress,
  cancelled,
}: {
  /** first month to include */
  from: { year: number; month: number };
  months: number;
  /** "yyyy-mm-dd"; earlier days are left out */
  notBefore?: string;
  place: Place;
  lang: Lang;
  choice: ExportChoice;
  personal?: Personal;
  onProgress?: (done: number) => void;
  cancelled?: () => boolean;
}): Promise<IcsEvent[]> {
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const where = `${place.latitude.toFixed(2)},${place.longitude.toFixed(2)}`;
  const events: IcsEvent[] = [];
  for (let i = 0; i < months; i++) {
    await new Promise((r) => setTimeout(r, 0));
    if (cancelled?.()) return [];
    const first: Ymd = shiftDays({ year: from.year, month: from.month + i, day: 1 }, 0);
    const days = buildMonthCalendar(first.year, first.month, place.latitude, place.longitude, place.timezone);

    for (const d of days) {
      const date = d.date;
      if (choice.festivals) {
        for (const f of d.festivals) {
          if (notBefore && date < notBefore) continue;
          events.push({ uid: icsUid("festival", date, f.en), date, summary: lang === "hi" ? f.hi : f.en });
        }
      }
      if (notBefore && date < notBefore) continue;
      if (choice.rahuKaal) {
        const w = dayTimings(d).rahuKaal;
        if (w) {
          events.push({
            uid: icsUid("rahu", date, where),
            start: w[0],
            end: w[1],
            summary: L("Rahu Kaal", "राहु काल"),
            location: place.place || undefined,
          });
        }
      }
      if (choice.goodDays && personal) {
        if (personalDayQuality(d, personal.nakshatra, personal.moonSign).quality === 2) {
          events.push({
            uid: icsUid("good", personal.profileId, date),
            date,
            summary: L(`Favourable day for ${personal.name}`, `${personal.name} के लिए अनुकूल दिन`),
          });
        }
      }
    }
    onProgress?.(i + 1);
  }
  return events;
}

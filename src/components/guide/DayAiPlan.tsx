"use client";

// The AI's do-and-don't plan for one date and one person. The model gets the
// chart as it stands on that date and the hours already worked out, and may
// only use those hours; a second AI then checks what it wrote.

import { AiReading } from "@/components/ai/AiReading";
import type { StreamIo } from "@/components/ai/useStream";
import { fmtYmd, isoDate, type Ymd } from "@/components/calendar/dates";
import { callAi, type AiConfig } from "@/lib/aiClient";
import { dayPlanQuestion } from "@/lib/dayPlanQuestion";
import type { DayPlan } from "@/lib/astro/dayPlan";
import type { CalendarDayInfo } from "@/lib/astro/hinduCalendar";
import type { Kundli, StoredProfile } from "@/lib/astro/types";
import { readingKey, readingVersion } from "@/lib/readings";
import { useI18n } from "@/lib/i18n";
import type { Place } from "@/lib/place";

export function DayAiPlan({
  date,
  info,
  place,
  plan,
  profile,
  kundli,
}: {
  date: Ymd;
  info: CalendarDayInfo;
  place: Place;
  plan: DayPlan;
  profile: StoredProfile;
  kundli: Kundli;
}) {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const day = fmtYmd(date, lang, { day: "numeric", month: "long" });

  const request = (cfg: AiConfig, io: StreamIo) =>
    callAi(dayPlanQuestion(kundli, info, plan, place), kundli, lang, cfg, "dayplan", {
      ...io,
      currentPlace: place.place,
      // the chart's dashas and transits as of the chosen date, not of today
      atMs: info.refMs,
    });

  return (
    <AiReading
      subject={readingKey("day", profile.id!, isoDate(date), `${place.latitude},${place.longitude}`, place.timezone, lang)}
      version={readingVersion([profile])}
      profileIds={[profile.id!]}
      title={L(`Your AI plan for ${day}`, `${day} के लिए आपकी AI योजना`)}
      buttonLabel={L("Get my AI plan for this day", "इस दिन की AI योजना बनाएँ")}
      request={request}
    />
  );
}

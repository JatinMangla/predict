"use client";

// The AI's do-and-don't plan for one date and one person. The model gets the
// chart as it stands on that date and the hours already worked out, and may
// only use those hours; a second AI then checks what it wrote.

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { AiReading } from "@/components/ai/AiReading";
import type { StreamIo } from "@/components/ai/useStream";
import { callAi, type AiConfig } from "@/lib/aiClient";
import { db } from "@/lib/db";
import { dayPlanQuestion } from "@/lib/dayPlanQuestion";
import type { DayPlan } from "@/lib/astro/dayPlan";
import type { CalendarDayInfo } from "@/lib/astro/hinduCalendar";
import { getKundli } from "@/lib/kundliCache";
import { readingKey, readingVersion } from "@/lib/readings";
import { useI18n } from "@/lib/i18n";
import type { Place } from "@/lib/place";
import { fmtYmd, isoDate, type Ymd } from "./dates";

export function DayAiPlan({
  date,
  info,
  place,
  plan,
  profileId,
}: {
  date: Ymd;
  info: CalendarDayInfo;
  place: Place;
  plan: DayPlan;
  profileId?: number;
}) {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const profiles = useLiveQuery(() => db.profiles.orderBy("createdAt").reverse().toArray(), []);
  const [chosen, setChosen] = useState<number | null>(null);
  const profile = profiles?.find((p) => p.id === (profileId ?? chosen)) ?? (profileId ? undefined : profiles?.[0]);

  const kundli = useMemo(() => {
    try {
      return profile ? getKundli(profile) : null;
    } catch {
      return null;
    }
  }, [profile]);

  if (!profiles) return null;
  if (!profile || !kundli) {
    return (
      <p className="mt-3 text-sm text-(--color-ink-soft)">
        {L("Create a kundli to get an AI plan made for you.", "अपने लिए AI योजना पाने हेतु कुंडली बनाएँ।")}
      </p>
    );
  }

  const request = (cfg: AiConfig, io: StreamIo) =>
    callAi(dayPlanQuestion(kundli, info, plan, place), kundli, lang, cfg, "dayplan", {
      ...io,
      currentPlace: place.place,
      // the chart's dashas and transits as of the chosen date, not of today
      atMs: info.refMs,
    });

  const day = fmtYmd(date, lang, { day: "numeric", month: "long" });
  return (
    <div className="mt-4 border-t border-(--color-line) pt-4">
      {!profileId && profiles.length > 1 && (
        <label className="mb-3 block text-sm">
          <span className="mb-1 block text-(--color-ink-soft)">{L("Plan for", "किसके लिए")}</span>
          <select className="field" value={profile.id} onChange={(e) => setChosen(Number(e.target.value))}>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <AiReading
        bare
        subject={readingKey("day", profile.id!, isoDate(date), `${place.latitude},${place.longitude}`, place.timezone, lang)}
        version={readingVersion([profile])}
        profileIds={[profile.id!]}
        title={L(`${profile.name}: plan for ${day}`, `${profile.name}: ${day} की योजना`)}
        buttonLabel={L("Get my AI plan for this day", "इस दिन की AI योजना बनाएँ")}
        request={request}
      />
    </div>
  );
}

"use client";

// Hindu calendar (panchang) for where you are: tithi, Moon and festivals by
// day, with each day's timings. Fully offline.

import { useMemo } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { AppShell } from "@/components/AppShell";
import { PageLoading } from "@/components/ui";
import { CalendarView } from "@/components/calendar/CalendarView";
import { safeZone } from "@/components/calendar/dates";
import { db } from "@/lib/db";
import { useI18n } from "@/lib/i18n";
import { useCurrentPlace, type Place } from "@/lib/place";

const DELHI: Place = { place: "Delhi", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };

export default function CalendarPage() {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const profiles = useLiveQuery(() => db.profiles.toArray(), []);
  const here = useCurrentPlace();

  // Where you are now (Settings), else the first saved profile's birthplace,
  // else Delhi. Undefined until both have loaded, so the month is built once.
  const source = here === undefined || (!here && !profiles) ? undefined : (here ?? profiles?.[0] ?? DELHI);
  const name = source?.place ?? "";
  const latitude = source?.latitude;
  const longitude = source?.longitude;
  const timezone = source?.timezone;
  const place = useMemo<Place | null>(
    () =>
      latitude === undefined || longitude === undefined
        ? null
        : { place: name, latitude, longitude, timezone: safeZone(timezone) },
    [name, latitude, longitude, timezone]
  );

  return (
    <AppShell>
      {!place ? (
        <PageLoading />
      ) : (
        <CalendarView
          key={`${place.latitude},${place.longitude},${place.timezone}`}
          title={L("Hindu calendar", "हिंदू पंचांग")}
          place={place}
        >
          {profiles && profiles.length > 0 && (
            <nav aria-label={L("Personal calendars", "निजी कैलेंडर")} className="no-print mb-4 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-(--color-ink-soft)">{L("Personal calendar", "निजी कैलेंडर")}</span>
              {profiles.map((p) => (
                <Link key={p.id} href={`/calendar/${p.id}`} className="btn min-h-11">
                  {p.name}
                </Link>
              ))}
            </nav>
          )}
        </CalendarView>
      )}
    </AppShell>
  );
}

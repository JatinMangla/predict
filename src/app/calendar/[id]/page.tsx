"use client";

// The calendar read for one person: each day marked by Tarabala (day star vs
// birth star) and Chandra Bala (transit Moon vs natal Moon), with advice in
// the day view. Fully offline.

import { use, useMemo } from "react";
import { AppShell } from "@/components/AppShell";
import { ProfileTheme } from "@/components/ProfileTheme";
import { PageLoading, ProfileMissing } from "@/components/ui";
import { CalendarView } from "@/components/calendar/CalendarView";
import type { Personal } from "@/components/calendar/DayDetails";
import { safeZone } from "@/components/calendar/dates";
import { useKundli } from "@/lib/useKundli";
import { useI18n } from "@/lib/i18n";
import { useCurrentPlace, placeOrFallback, type Place } from "@/lib/place";

export default function PersonalCalendarPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { profile, kundli, loading, error } = useKundli(Number(id));
  const { lang } = useI18n();
  const here = useCurrentPlace();

  // Day timings follow where the person is now, not the birth place
  const place = useMemo<Place | null>(() => {
    if (!profile || here === undefined) return null;
    const p = placeOrFallback(here, profile);
    return { ...p, timezone: safeZone(p.timezone) };
  }, [here, profile]);

  const personal = useMemo<Personal | null>(() => {
    if (!kundli || !profile) return null;
    const moon = kundli.planets.find((p) => p.id === "Moon")!;
    return {
      profileId: Number(id),
      name: profile.name,
      nakshatra: moon.nakshatra,
      moonSign: moon.sign,
      dasha: kundli.dasha,
    };
  }, [kundli, profile, id]);

  if (loading) return <AppShell><PageLoading /></AppShell>;
  if (error || !kundli || !profile || !personal) {
    return <AppShell><ProfileMissing message={error} /></AppShell>;
  }

  return (
    <ProfileTheme birthdayNumber={kundli.numerology.birthdayNumber}>
      <AppShell>
        {!place ? (
          <PageLoading />
        ) : (
          <CalendarView
            key={`${place.latitude},${place.longitude},${place.timezone}`}
            title={lang === "hi" ? `${profile.name} का कैलेंडर` : `Calendar for ${profile.name}`}
            place={place}
            personal={personal}
          />
        )}
      </AppShell>
    </ProfileTheme>
  );
}

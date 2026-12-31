// Panchang: the five limbs of the Vedic day — tithi, vara, nakshatra, yoga, karana.

import type { PanchangInfo } from "./types";
import {
  TITHI_NAMES,
  KARANA_MOVABLE,
  KARANA_FIXED,
  norm360,
} from "./constants";
import { siderealLongitude, sunriseSunsetOnDate, riseSetAfter } from "./ephemeris";
import { nakshatraOf } from "./nakshatra";

/** Karana name for a 0–59 index within the lunar month */
export function karanaName(index: number): string {
  if (index === 0) return KARANA_FIXED.first; // Kimstughna
  if (index >= 57) return KARANA_FIXED.others[index - 57]; // Shakuni, Chatushpada, Naga
  return KARANA_MOVABLE[(index - 1) % 7];
}

/** Tithi display name (1–15 within each paksha; Purnima/Amavasya at the ends) */
export function tithiDisplayName(tithi: number): string {
  if (tithi === 14) return TITHI_NAMES[14].en; // Purnima
  if (tithi === 29) return TITHI_NAMES[15].en; // Amavasya
  const withinPaksha = tithi % 15;
  return TITHI_NAMES[withinPaksha].en;
}

/**
 * Compute panchang for an instant.
 * `localDate` (yyyy-mm-dd of the birth place calendar) determines the vara;
 * if the instant falls before sunrise, the previous day's vara applies.
 */
export function computePanchang(
  utcMs: number,
  latitude: number,
  longitude: number,
  localDate: string
): PanchangInfo {
  const moon = siderealLongitude("Moon", utcMs);
  const sun = siderealLongitude("Sun", utcMs);
  const elong = norm360(moon - sun);

  const tithi = Math.floor(elong / 12); // 0–29
  const paksha = tithi < 15 ? "shukla" : "krishna";
  const yoga = Math.floor(norm360(moon + sun) / (360 / 27)); // 0–26
  const karana = Math.floor(elong / 6); // 0–59
  const nakshatra = nakshatraOf(moon);

  // Vara: weekday of the local calendar date, shifted back one day if the
  // moment is before THAT date's sunrise (the Vedic day runs sunrise to
  // sunrise). Sunrise is searched for the civil date itself, so a birth at
  // 22:30 keeps its own weekday.
  const [y, m, d] = localDate.split("-").map(Number);
  let varaDayMs = Date.UTC(y, m - 1, d);
  const rs = sunriseSunsetOnDate(y, m, d, latitude, longitude);
  if (rs.sunrise !== undefined && utcMs < rs.sunrise) {
    varaDayMs -= 86400 * 1000;
  }
  const vara = new Date(varaDayMs).getUTCDay();

  return {
    tithi,
    tithiName: tithiDisplayName(tithi),
    paksha,
    vara,
    yoga,
    karana,
    nakshatra,
    sunrise: rs.sunrise !== undefined ? new Date(rs.sunrise).toISOString() : undefined,
    sunset: rs.sunset !== undefined ? new Date(rs.sunset).toISOString() : undefined,
  };
}

/**
 * Instant at which an ever-increasing angle next reaches a multiple of `span`
 * degrees: secant steps from its mean rate, to within a few seconds.
 */
function nextBoundary(
  angle: (ms: number) => number,
  span: number,
  meanDegPerDay: number,
  utcMs: number
): number {
  const start = angle(utcMs);
  const target = (Math.floor(start / span) + 1) * span;
  let rate = meanDegPerDay / (86400 * 1000);
  let t = utcMs;
  let value = start;
  for (let i = 0; i < 12; i++) {
    const step = (target - value) / rate;
    const next = t + step;
    // unwrapped against the last sample, so 360° → 0° stays continuous
    const nextValue = value + ((angle(next) - value + 540) % 360) - 180;
    if (Math.abs(step) < 10_000) return Math.round(next);
    rate = (nextValue - value) / step;
    t = next;
    value = nextValue;
  }
  return Math.round(t);
}

/** When the tithi, nakshatra, yoga and karana running at `utcMs` end (UTC ms) */
export function panchangEnds(utcMs: number): {
  tithiEnd: number;
  nakshatraEnd: number;
  yogaEnd: number;
  karanaEnd: number;
} {
  const moon = (ms: number) => siderealLongitude("Moon", ms);
  const sun = (ms: number) => siderealLongitude("Sun", ms);
  const elong = (ms: number) => norm360(moon(ms) - sun(ms));
  const sum = (ms: number) => norm360(moon(ms) + sun(ms));
  return {
    tithiEnd: nextBoundary(elong, 12, 12.19, utcMs),
    nakshatraEnd: nextBoundary(moon, 360 / 27, 13.18, utcMs),
    yogaEnd: nextBoundary(sum, 360 / 27, 14.16, utcMs),
    karanaEnd: nextBoundary(elong, 6, 12.19, utcMs),
  };
}

/**
 * Moonrise and moonset within the civil day starting at `dayStartMs`. Either
 * can be absent: the Moon rises about 50 minutes later each day.
 */
export function moonRiseSet(
  dayStartMs: number,
  latitude: number,
  longitude: number,
  dayEndMs: number = dayStartMs + 86400 * 1000
): { moonrise?: number; moonset?: number } {
  const within = (direction: 1 | -1) => {
    const t = riseSetAfter("Moon", direction, dayStartMs, latitude, longitude, 1.1);
    return t !== undefined && t < dayEndMs ? t : undefined;
  };
  return { moonrise: within(1), moonset: within(-1) };
}

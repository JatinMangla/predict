// One computed chart per profile version. Every page needs the same Kundli,
// so navigating between them must not redo the astronomy.

import { computeKundli } from "@/lib/astro/kundli";
import type { BirthDetails, Kundli } from "@/lib/astro/types";

const MAX = 24;
const cache = new Map<string, Kundli>();

function keyOf(b: BirthDetails): string {
  // Numerology's personal year/month depend on today's date, so a chart
  // cached yesterday must not be reused today.
  const today = new Date().toDateString();
  return JSON.stringify([
    b.name, b.gender, b.localDateTime, b.timezone, b.latitude, b.longitude, b.place, today,
  ]);
}

/** computeKundli with an LRU cache keyed on the birth details. Treat the result as read-only. */
export function getKundli(birth: BirthDetails): Kundli {
  const key = keyOf(birth);
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const k = computeKundli(birth);
  cache.set(key, k);
  if (cache.size > MAX) cache.delete(cache.keys().next().value!);
  return k;
}

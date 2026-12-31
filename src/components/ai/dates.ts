// Calendar arithmetic on local days (safe across daylight-saving changes).

/** yyyy-mm-dd for a local date */
export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** local midnight ms for a yyyy-mm-dd string */
export function dayStart(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
}

export function isIsoDate(s: string | null): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && isoDate(new Date(dayStart(s))) === s;
}

export function addDays(ms: number, days: number): number {
  const d = new Date(ms);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

/** Local midnight of the Monday of the week containing `ms` */
export function weekStart(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

/** UTC date of an instant, for the text handed to the AI */
export const utcDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

// IANA time-zone arithmetic on the browser's own Intl data. It replaces
// luxon (21 kB gzipped on every page) for the few operations we need;
// zone.test.ts checks it against luxon across zones, DST changes and history.

const MIN = 60_000;
const formats = new Map<string, Intl.DateTimeFormat | null>();

function formatFor(zone: string): Intl.DateTimeFormat | null {
  let f = formats.get(zone);
  if (f === undefined) {
    try {
      f = new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        era: "short",
      });
    } catch {
      f = null;
    }
    formats.set(zone, f);
  }
  return f;
}

export function isValidZone(zone: string): boolean {
  return zone !== "" && formatFor(zone) !== null;
}

/** Offset from UTC in minutes at an instant (fractional for old local mean times) */
export function zoneOffset(zone: string, ms: number): number {
  const f = formatFor(zone);
  if (!f) throw new Error(`Unknown time zone: ${zone}`);
  const p: Record<string, string> = {};
  for (const part of f.formatToParts(ms)) p[part.type] = part.value;
  const year = p.era === "BC" ? 1 - Number(p.year) : Number(p.year);
  const wall = new Date(0);
  wall.setUTCFullYear(year, Number(p.month) - 1, Number(p.day));
  wall.setUTCHours(Number(p.hour), Number(p.minute), Number(p.second));
  return (wall.getTime() - Math.floor(ms / 1000) * 1000) / MIN;
}

/** The offsets in force just before and just after a wall-clock moment */
function nearbyOffsets(zone: string, wallMs: number): [number, number] {
  return [zoneOffset(zone, wallMs - 86_400_000), zoneOffset(zone, wallMs + 86_400_000)];
}

/**
 * Wall-clock time (as if it were UTC ms) to the instant it names. A time that
 * happened twice gives the first; one that was skipped moves forward by the gap.
 */
export function wallToUtc(zone: string, wallMs: number): number {
  const [before, after] = nearbyOffsets(zone, wallMs);
  for (const o of [before, after]) {
    const at = wallMs - o * MIN;
    if (zoneOffset(zone, at) === o) return at;
  }
  return wallMs - Math.min(before, after) * MIN;
}

/** Whether a wall-clock time was skipped or repeated by a clock change */
export function wallIssue(zone: string, wallMs: number): "gap" | "ambiguous" | null {
  const matches = [...new Set(nearbyOffsets(zone, wallMs))].filter(
    (o) => zoneOffset(zone, wallMs - o * MIN) === o
  ).length;
  return matches === 0 ? "gap" : matches > 1 ? "ambiguous" : null;
}

/** "yyyy-mm-ddThh:mm[:ss]" as UTC ms, or null when it is not a real date and time */
export function parseWall(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/.exec(iso);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map((x) => Number(x ?? 0));
  const t = new Date(0);
  t.setUTCFullYear(y, mo - 1, d);
  t.setUTCHours(h, mi, s);
  const real = t.getUTCMonth() === mo - 1 && t.getUTCDate() === d && h < 24 && mi < 60 && s < 60;
  return real ? t.getTime() : null;
}

// Pure RFC 5545 (iCalendar) generator. No DOM, no clock: the caller passes
// DTSTAMP, so the same input always gives the same file.

export type IcsEvent = {
  /** Stable across exports, so re-importing updates instead of duplicating */
  uid: string;
  summary: string;
  description?: string;
  location?: string;
} & (
  | {
      /** All-day event on this civil date, "yyyy-mm-dd" */
      date: string;
    }
  | {
      /** UTC ms */
      start: number;
      end: number;
      /** ring at the start */
      alarm?: boolean;
      /** does not mark the person busy */
      free?: boolean;
    }
);

const DOMAIN = "kundli-predict";

/** A UID built only from what identifies the event. ASCII, safe to fold. */
export function icsUid(...parts: (string | number)[]): string {
  const raw = parts.join("|");
  // FNV-1a keeps non-Latin names distinct after the readable part drops them
  let h = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  const readable = raw
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  return `${readable}-${h.toString(16).padStart(8, "0")}@${DOMAIN}`;
}

/** TEXT value escaping (RFC 5545 section 3.3.11) */
export function escapeText(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");
}

function utf8Length(codePoint: number): number {
  if (codePoint < 0x80) return 1;
  if (codePoint < 0x800) return 2;
  if (codePoint < 0x10000) return 3;
  return 4;
}

/**
 * Fold a content line at 75 OCTETS (section 3.1). Continuation lines start
 * with a space that counts toward their 75; characters are never split.
 */
export function foldLine(line: string): string {
  let out = "";
  let used = 0;
  for (const ch of line) {
    const n = utf8Length(ch.codePointAt(0)!);
    if (used + n > 75) {
      out += "\r\n ";
      used = 1;
    }
    out += ch;
    used += n;
  }
  return out;
}

/** 20260114T013000Z */
function utcStamp(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z").replace(/[-:]/g, "");
}

const compact = (date: string) => date.replace(/-/g, "");

function nextDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

export function buildIcs(events: IcsEvent[], opts: { now: number; name?: string }): string {
  const stamp = utcStamp(opts.now);
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Kundli Predict//Calendar//EN", "CALSCALE:GREGORIAN"];
  if (opts.name) lines.push(`X-WR-CALNAME:${escapeText(opts.name)}`);

  for (const e of events) {
    lines.push("BEGIN:VEVENT", `UID:${e.uid}`, `DTSTAMP:${stamp}`);
    if ("date" in e) {
      lines.push(
        `DTSTART;VALUE=DATE:${compact(e.date)}`,
        `DTEND;VALUE=DATE:${compact(nextDate(e.date))}`,
        // an all-day note must not mark the person busy
        "TRANSP:TRANSPARENT"
      );
    } else {
      lines.push(`DTSTART:${utcStamp(e.start)}`, `DTEND:${utcStamp(e.end)}`);
      if (e.free) lines.push("TRANSP:TRANSPARENT");
    }
    lines.push(`SUMMARY:${escapeText(e.summary)}`);
    if (e.description) lines.push(`DESCRIPTION:${escapeText(e.description)}`);
    if (e.location) lines.push(`LOCATION:${escapeText(e.location)}`);
    if ("start" in e && e.alarm) {
      lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escapeText(e.summary)}`, "TRIGGER:PT0S", "END:VALARM");
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

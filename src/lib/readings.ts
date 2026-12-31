// Saved AI readings (outside the Ask page). A reading belongs to one subject;
// reopening it costs no quota, and it expires when a chart behind it changes.

import type { AnswerCheck } from "./answerCheck";
import { db, type ReadingRecord } from "./db";

/**
 * `kind:<id>` (or `kind:<id>-<id2>`, order preserved) followed by `:rest…`.
 * Everything that changes what the reading says must be in here.
 */
export function readingKey(kind: string, ids: number | number[], ...rest: string[]): string {
  return [kind, ([] as number[]).concat(ids).join("-"), ...rest].join(":");
}

/** Changes whenever any of the profiles behind a reading is edited */
export function readingVersion(profiles: { updatedAt: number }[]): string {
  return profiles.map((p) => p.updatedAt).join("-");
}

/** The saved reading, or null when there is none or a chart changed since */
export async function loadReading(key: string, version: string): Promise<ReadingRecord | null> {
  const rec = await db.readings.get(key);
  return rec && rec.version === version ? rec : null;
}

export async function saveReading(rec: ReadingRecord): Promise<void> {
  await db.readings.put(rec);
}

/** Add the second AI's findings, unless the reading was replaced meanwhile */
export async function saveCheck(key: string, createdAt: number, check: AnswerCheck): Promise<void> {
  await db.readings.where("key").equals(key).and((r) => r.createdAt === createdAt).modify({ check });
}

/** Short stable hash, for subjects defined by free text */
export function textHash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) ^ s.charCodeAt(i)) >>> 0;
  return `${s.length}.${h.toString(36)}`;
}

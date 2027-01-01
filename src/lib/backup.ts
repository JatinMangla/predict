// Export and import of everything saved on this device. The file is checked
// row by row before anything is written, and written in one transaction.
// API keys never go into a backup.

import { z } from "zod";
import { db, getSetting, setSetting, type QARecord, type ReadingRecord, type SettingRecord } from "./db";
import { sameAs, type PredictionRecord } from "./journal";
import type { StoredProfile } from "./astro/types";

export const BACKUP_VERSION = 2;
/** settings key holding the time of the last export (ms epoch) */
export const LAST_BACKUP_KEY = "lastBackupAt";

/** Never exported or imported: secrets, and facts about this device only */
export const isPrivateSetting = (key: string): boolean =>
  /key$|apikey|api_key|token|secret|password/i.test(key) || key === LAST_BACKUP_KEY;

const ProfileRow = z
  .object({
    id: z.number().int().positive().optional(),
    name: z.string().trim().min(1).max(200),
    gender: z.enum(["male", "female", "other"]),
    localDateTime: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/),
    timezone: z.string().min(1).max(100),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    place: z.string().max(300),
    createdAt: z.number(),
    updatedAt: z.number().optional(),
  })
  .passthrough();

const QaRow = z
  .object({
    profileId: z.number().int(),
    question: z.string(),
    answer: z.string(),
    source: z.enum(["engine", "ai"]),
    confidence: z.number().optional(),
    createdAt: z.number(),
  })
  .passthrough();

const ReadingRow = z.object({
  key: z.string().min(1),
  profileIds: z.array(z.number().int()).min(1),
  version: z.string(),
  answer: z.string(),
  provider: z.string(),
  createdAt: z.number(),
  check: z
    .object({
      model: z.string(),
      checked: z.number(),
      errors: z.array(z.object({ quote: z.string(), correction: z.string() })),
    })
    .optional()
    .catch(undefined),
});

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const PredictionRow = z.object({
  profileId: z.number().int(),
  text: z.string().min(1).max(2000),
  area: z.string().optional(),
  source: z.enum(["app", "ai", "own"]),
  start: Day,
  end: Day,
  chance: z.enum(["high", "medium", "low"]).optional(),
  createdAt: z.number(),
  result: z.enum(["yes", "partly", "no"]).optional(),
  note: z.string().optional(),
  judgedAt: z.number().optional(),
});

const SettingRow = z.object({ key: z.string().min(1), value: z.string() });

export interface Problem {
  table: "profiles" | "qaHistory" | "readings" | "predictions" | "settings";
  /** 1-based position in the file */
  row: number;
  message: string;
}

export interface ParsedBackup {
  profiles: StoredProfile[];
  qaHistory: QARecord[];
  readings: ReadingRecord[];
  predictions: PredictionRecord[];
  settings: SettingRecord[];
  problems: Problem[];
}

/** Identifies the same person across devices, whatever the row id */
export const profileIdentity = (p: {
  name: string;
  localDateTime: string;
  latitude: number;
  longitude: number;
}): string => `${p.name}|${p.localDateTime}|${p.latitude.toFixed(3)}|${p.longitude.toFixed(3)}`;

/** Check a parsed backup file. Throws if it is not a backup at all. */
export function parseBackup(data: unknown): ParsedBackup {
  const root = data as Record<string, unknown> | null;
  if (!root || typeof root !== "object" || !Array.isArray(root.profiles)) {
    throw new Error("not-a-backup");
  }
  if (typeof root.version === "number" && root.version > BACKUP_VERSION) {
    throw new Error("newer-version");
  }
  const problems: Problem[] = [];
  const rows = <S extends z.ZodTypeAny>(table: Problem["table"], schema: S): z.output<S>[] => {
    const list = root[table];
    if (list === undefined) return [];
    if (!Array.isArray(list)) throw new Error("not-a-backup");
    return list.flatMap((item, i) => {
      const r = schema.safeParse(item);
      if (r.success) return [r.data];
      const issue = r.error.issues[0];
      problems.push({ table, row: i + 1, message: `${issue.path.join(".") || "row"}: ${issue.message}` });
      return [];
    });
  };
  return {
    profiles: rows("profiles", ProfileRow).map((p) => ({
      ...p,
      updatedAt: p.updatedAt ?? p.createdAt,
    })) as StoredProfile[],
    qaHistory: rows("qaHistory", QaRow) as QARecord[],
    readings: rows("readings", ReadingRow) as ReadingRecord[],
    predictions: rows("predictions", PredictionRow) as PredictionRecord[],
    settings: rows("settings", SettingRow).filter((s) => !isPrivateSetting(s.key!)) as SettingRecord[],
    problems,
  };
}

/**
 * Rewrite the profile ids inside a reading key (`kind:<id>[-<id2>]:…`).
 * Null when the key has another shape or names a profile we do not have.
 */
export function remapReadingKey(key: string, idMap: Map<number, number>): string | null {
  const parts = key.split(":");
  if (parts.length < 2 || !/^\d+(-\d+)*$/.test(parts[1])) return null;
  const ids = parts[1].split("-").map((s) => idMap.get(Number(s)));
  if (ids.some((id) => id === undefined)) return null;
  parts[1] = ids.join("-");
  return parts.join(":");
}

/** A reading moved onto this device's profile ids, or null if it cannot be */
export function remapReading(r: ReadingRecord, idMap: Map<number, number>): ReadingRecord | null {
  const key = remapReadingKey(r.key, idMap);
  const profileIds = r.profileIds.map((id) => idMap.get(id));
  if (key === null || profileIds.some((id) => id === undefined)) return null;
  return { ...r, key, profileIds: profileIds as number[] };
}

export interface ImportResult {
  profiles: number;
  answers: number;
  readings: number;
  predictions: number;
  settings: number;
  problems: Problem[];
}

/** Merge a backup into this device. Re-importing the same file adds nothing. */
export async function importBackup(data: unknown): Promise<ImportResult> {
  const parsed = parseBackup(data);
  const out: ImportResult = { profiles: 0, answers: 0, readings: 0, predictions: 0, settings: 0, problems: parsed.problems };
  const orphan = (table: Problem["table"], row: number) =>
    out.problems.push({ table, row, message: "belongs to a profile that is not in this file" });

  await db.transaction("rw", [db.profiles, db.qaHistory, db.readings, db.predictions, db.settings], async () => {
    const localIds = new Map((await db.profiles.toArray()).map((p) => [profileIdentity(p), p.id!]));
    const idMap = new Map<number, number>();
    for (const { id: oldId, ...row } of parsed.profiles) {
      const identity = profileIdentity(row);
      let id = localIds.get(identity);
      if (id === undefined) {
        id = (await db.profiles.add(row)) as number;
        localIds.set(identity, id);
        out.profiles++;
      }
      if (oldId !== undefined) idMap.set(oldId, id);
    }

    const qaKey = (h: QARecord) => `${h.profileId}|${h.createdAt}|${h.question}`;
    const seen = new Set((await db.qaHistory.toArray()).map(qaKey));
    for (const [i, { id: _id, ...row }] of parsed.qaHistory.entries()) {
      const profileId = idMap.get(row.profileId);
      if (profileId === undefined) {
        orphan("qaHistory", i + 1);
        continue;
      }
      const next = { ...row, profileId };
      if (seen.has(qaKey(next))) continue;
      seen.add(qaKey(next));
      await db.qaHistory.add(next);
      out.answers++;
    }

    for (const [i, row] of parsed.readings.entries()) {
      const next = remapReading(row, idMap);
      if (!next) {
        orphan("readings", i + 1);
        continue;
      }
      const local = await db.readings.get(next.key);
      if (local && local.createdAt >= next.createdAt) continue;
      await db.readings.put(next);
      out.readings++;
    }

    const journal = await db.predictions.toArray();
    for (const [i, row] of parsed.predictions.entries()) {
      const profileId = idMap.get(row.profileId);
      if (profileId === undefined) {
        orphan("predictions", i + 1);
        continue;
      }
      const next = { ...row, profileId };
      const local = journal.find((p) => sameAs(p, next));
      if (!local) {
        await db.predictions.add(next);
        journal.push(next);
        out.predictions++;
      } else if (!local.result && next.result && local.id !== undefined) {
        // judged on the other device
        await db.predictions.update(local.id, { result: next.result, note: next.note, judgedAt: next.judgedAt });
        out.predictions++;
      }
    }

    // What is already chosen on this device wins over the file
    for (const s of parsed.settings) {
      if (await db.settings.get(s.key)) continue;
      await db.settings.put(s);
      out.settings++;
    }
  });
  return out;
}

export async function buildBackup() {
  return db.transaction("r", [db.profiles, db.qaHistory, db.readings, db.predictions, db.settings], async () => ({
    app: "kundli-predict",
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    profiles: await db.profiles.toArray(),
    qaHistory: await db.qaHistory.toArray(),
    readings: await db.readings.toArray(),
    predictions: await db.predictions.toArray(),
    settings: (await db.settings.toArray()).filter((s) => !isPrivateSetting(s.key)),
  }));
}

/** Save the backup file through the browser and remember when */
export async function downloadBackup(): Promise<void> {
  const blob = new Blob([JSON.stringify(await buildBackup(), null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `kundli-predict-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  await setSetting(LAST_BACKUP_KEY, String(Date.now()));
}

export async function lastBackupAt(): Promise<number | null> {
  const n = Number(await getSetting(LAST_BACKUP_KEY));
  return n > 0 ? n : null;
}

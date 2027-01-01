// Local-first storage: profiles, Q&A history, and app settings live in
// IndexedDB on the device. No personal data leaves the browser.

import Dexie, { type EntityTable } from "dexie";
import type { AnswerCheck } from "./answerCheck";
import type { PredictionRecord } from "./journal";
import type { StoredProfile } from "./astro/types";

export interface QARecord {
  id?: number;
  profileId: number;
  question: string;
  answer: string;
  source: "engine" | "ai";
  confidence?: number;
  /** what the second AI found */
  check?: AnswerCheck;
  createdAt: number;
}

export interface SettingRecord {
  key: string;
  value: string;
}

/** One row per AI call — powers the visible usage/cost meter and daily cap */
export interface AiUsageRecord {
  id?: number;
  /** local calendar date yyyy-mm-dd */
  date: string;
  provider: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  createdAt: number;
}

/** A saved AI reading outside the Ask page, reopened without spending quota */
export interface ReadingRecord {
  /** e.g. "rashi:12:career:monthly:2026-12-01:en" — see readingKey */
  key: string;
  /** profiles this reading is about; deleted along with any of them */
  profileIds: number[];
  /** profile.updatedAt values joined; a mismatch means the chart changed since */
  version: string;
  answer: string;
  provider: string;
  createdAt: number;
  /** what the second AI found */
  check?: AnswerCheck;
}

const db = new Dexie("kundli-predict") as Dexie & {
  profiles: EntityTable<StoredProfile, "id">;
  qaHistory: EntityTable<QARecord, "id">;
  settings: EntityTable<SettingRecord, "key">;
  aiUsage: EntityTable<AiUsageRecord, "id">;
  readings: EntityTable<ReadingRecord, "key">;
  predictions: EntityTable<PredictionRecord, "id">;
};

db.version(1).stores({
  profiles: "++id, name, createdAt",
  qaHistory: "++id, profileId, createdAt",
  settings: "key",
});

db.version(2).stores({
  profiles: "++id, name, createdAt",
  qaHistory: "++id, profileId, createdAt",
  settings: "key",
  aiUsage: "++id, date, createdAt",
});

db.version(3).stores({
  readings: "key, *profileIds, createdAt",
});

db.version(4).stores({
  predictions: "++id, profileId, end",
});

export { db };

/** Delete a profile with everything saved about it */
export async function deleteProfile(id: number): Promise<void> {
  await db.transaction("rw", db.profiles, db.qaHistory, db.readings, db.predictions, async () => {
    await db.qaHistory.where("profileId").equals(id).delete();
    await db.readings.where("profileIds").equals(id).delete();
    await db.predictions.where("profileId").equals(id).delete();
    await db.profiles.delete(id);
  });
}

export async function getSetting(key: string): Promise<string | undefined> {
  const rec = await db.settings.get(key);
  return rec?.value;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await db.settings.put({ key, value });
}

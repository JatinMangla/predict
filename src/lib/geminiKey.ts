// The user's own Gemini key, kept in this browser's localStorage. Keys saved
// by earlier versions lived in IndexedDB and are moved over on first read.

import { db } from "./db";

const STORAGE_KEY = "geminiKey";

/** Undo what copying adds: spaces, line breaks, quotes, invisible characters */
export function cleanKey(raw: string): string {
  return raw.replace(/[^\x21-\x7e]/g, "").replace(/^["'`]+|["'`,;]+$/g, "");
}

export async function getGeminiKey(): Promise<string> {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored !== null) return stored;
    const old = cleanKey((await db.settings.get(STORAGE_KEY))?.value ?? "");
    if (old) {
      localStorage.setItem(STORAGE_KEY, old);
      await db.settings.delete(STORAGE_KEY);
    }
    return old;
  } catch {
    return "";
  }
}

/** Store the key ("" removes it); returns the cleaned value */
export async function setGeminiKey(raw: string): Promise<string> {
  const key = cleanKey(raw);
  // Clear the old copy too, or removing the key would bring it back
  await db.settings.delete(STORAGE_KEY).catch(() => {});
  if (key) localStorage.setItem(STORAGE_KEY, key);
  else localStorage.removeItem(STORAGE_KEY);
  return key;
}

export type KeyCheck = "ok" | "rejected" | "signed-out" | "unknown";

/** Ask Google (through our server) whether the key works. Uses no quota. */
export async function checkGeminiKey(key: string): Promise<KeyCheck> {
  try {
    const res = await fetch("/api/gemini-key", { method: "POST", headers: { "x-gemini-key": key } });
    if (res.status === 401 || res.redirected) return "signed-out";
    const result = (await res.json())?.result;
    return result === "ok" || result === "rejected" ? result : "unknown";
  } catch {
    return "unknown";
  }
}

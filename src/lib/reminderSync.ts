// Hands the coming reminders to the service worker and asks the browser to
// wake it now and then. Loaded on demand: it brings the calendar engine.

import { db, getSetting } from "./db";
import type { Lang } from "./i18n";
import { getKundli } from "./kundliCache";
import { getCurrentPlace, placeOrFallback } from "./place";
import { buildReminders, parseReminders, REMINDER_SETTING, type Reminder } from "./reminders";

const WAKE_TAG = "daily-reminder";

interface PeriodicSync {
  register(tag: string, o: { minInterval: number }): Promise<void>;
  unregister(tag: string): Promise<void>;
}
const periodic = (r: ServiceWorkerRegistration) => (r as unknown as { periodicSync?: PeriodicSync }).periodicSync;

/** The next 30 reminders as set up, or none */
export async function upcomingReminders(lang: Lang): Promise<Reminder[]> {
  const s = parseReminders(await getSetting(REMINDER_SETTING));
  const profile = s.profileId === null ? undefined : await db.profiles.get(s.profileId);
  if (!profile) return [];
  const predictions = await db.predictions.where("profileId").equals(profile.id!).toArray();
  return buildReminders({
    kundli: getKundli(profile),
    profileId: profile.id!,
    name: profile.name,
    place: placeOrFallback(await getCurrentPlace(), profile),
    time: s.time,
    lang,
    from: Date.now(),
    predictions,
  });
}

/** Send the plan to the worker. Returns whether the browser will wake it by itself. */
export async function syncReminders(lang: Lang): Promise<boolean> {
  if (!("serviceWorker" in navigator)) return false;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg?.active) return false;
  const s = parseReminders(await getSetting(REMINDER_SETTING));
  const on = s.enabled && typeof Notification !== "undefined" && Notification.permission === "granted";
  reg.active.postMessage({ type: "reminders", list: on ? await upcomingReminders(lang) : [] });
  const sync = periodic(reg);
  if (!sync) return false;
  try {
    if (on) await sync.register(WAKE_TAG, { minInterval: 3 * 3_600_000 });
    else await sync.unregister(WAKE_TAG);
    return on;
  } catch {
    return false; // needs the app to be installed, and the browser to agree
  }
}

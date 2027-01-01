"use client";

import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Notice, SectionTitle } from "@/components/ui";
import { db, setSetting } from "@/lib/db";
import { useI18n } from "@/lib/i18n";
import { parseReminders, REMINDER_SETTING, type ReminderSettings } from "@/lib/reminders";

const load = () => import("@/lib/reminderSync");

export function ReminderPanel() {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const profiles = useLiveQuery(() => db.profiles.toArray(), []);
  const saved = useLiveQuery(async () => parseReminders((await db.settings.get(REMINDER_SETTING))?.value), []);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported" | null>(null);
  const [message, setMessage] = useState<{ tone: "good" | "info" | "error"; text: string } | null>(null);

  useEffect(() => {
    setPermission(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
  }, []);

  if (!profiles || !saved || permission === null) return null;
  const profileId = profiles.some((p) => p.id === saved.profileId) ? saved.profileId : (profiles[0]?.id ?? null);
  const settings: ReminderSettings = { ...saved, profileId };

  const store = async (next: ReminderSettings) => {
    await setSetting(REMINDER_SETTING, JSON.stringify(next));
    return (await load()).syncReminders(lang);
  };

  const turnOn = async () => {
    setMessage(null);
    const answer = await Notification.requestPermission();
    setPermission(answer);
    if (answer !== "granted") {
      setMessage({
        tone: "error",
        text: L(
          "Notifications are blocked for this site. Allow them in the browser's site settings, or use the calendar file below.",
          "इस साइट के लिए सूचनाएँ बंद हैं। ब्राउज़र की साइट सेटिंग्स में अनुमति दें, या नीचे की कैलेंडर फ़ाइल का उपयोग करें।"
        ),
      });
      return;
    }
    const wakes = await store({ ...settings, enabled: true });
    setMessage(
      wakes
        ? { tone: "good", text: L("Reminders are on. They can arrive even when the app is closed, though the browser may delay them.", "रिमाइंडर चालू हैं। ऐप बंद होने पर भी आ सकते हैं, पर ब्राउज़र देर कर सकता है।") }
        : { tone: "info", text: L("Reminders are on, but this browser shows them only while the app is open. For a sure alarm, use the calendar file below.", "रिमाइंडर चालू हैं, पर यह ब्राउज़र इन्हें केवल ऐप खुला होने पर दिखाता है। पक्के अलार्म के लिए नीचे की कैलेंडर फ़ाइल लें।") }
    );
  };

  const download = async () => {
    setMessage(null);
    try {
      await setSetting(REMINDER_SETTING, JSON.stringify(settings));
      const [{ upcomingReminders }, { reminderEvents }, { buildIcs }, { downloadIcs }] = await Promise.all([
        load(),
        import("@/lib/reminders"),
        import("@/lib/ics"),
        import("@/components/calendar/download"),
      ]);
      const list = await upcomingReminders(lang);
      downloadIcs("daily-guide-30-days.ics", buildIcs(reminderEvents(list), { now: Date.now(), name: L("Daily guide", "दैनिक मार्गदर्शन") }));
      setMessage({
        tone: "good",
        text: L(
          `${list.length} mornings saved. Open the file to add them to your phone's calendar. Download again next month.`,
          `${list.length} सुबहें सहेजी गईं। फ़ोन के कैलेंडर में जोड़ने के लिए फ़ाइल खोलें। अगले महीने फिर डाउनलोड करें।`
        ),
      });
    } catch {
      setMessage({ tone: "error", text: L("The file could not be made. Try again.", "फ़ाइल नहीं बन सकी। दोबारा प्रयास करें।") });
    }
  };

  return (
    <section className="card p-5">
      <SectionTitle>{L("Morning reminder", "सुबह का रिमाइंडर")}</SectionTitle>
      <p className="text-sm text-(--color-ink-soft)">
        {L(
          "Each morning: what kind of day it is, the next good hours, Rahu Kaal, and festivals. Worked out on this device.",
          "हर सुबह: दिन कैसा है, अगला शुभ समय, राहु काल और त्योहार। इसी डिवाइस पर गणना होती है।"
        )}
      </p>
      {profileId === null ? (
        <p className="mt-3 text-sm">{L("Create a kundli first.", "पहले एक कुंडली बनाएँ।")}</p>
      ) : (
        <>
          <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block">{L("For", "किसके लिए")}</span>
              <select className="field" value={profileId} onChange={(e) => void store({ ...settings, profileId: Number(e.target.value) })}>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block">{L("Time", "समय")}</span>
              <input type="time" className="field" value={settings.time} onChange={(e) => e.target.value && void store({ ...settings, time: e.target.value })} />
            </label>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {permission !== "unsupported" &&
              (settings.enabled && permission === "granted" ? (
                <button
                  type="button"
                  className="btn min-h-11"
                  onClick={() => void store({ ...settings, enabled: false }).then(() => setMessage({ tone: "info", text: L("Reminders are off.", "रिमाइंडर बंद हैं।") }))}
                >
                  {L("Turn off notifications", "सूचनाएँ बंद करें")}
                </button>
              ) : (
                <button type="button" className="btn btn-primary min-h-11" onClick={() => void turnOn()}>
                  {L("Turn on notifications", "सूचनाएँ चालू करें")}
                </button>
              ))}
            <button type="button" className="btn min-h-11" onClick={() => void download()}>
              {L("Add 30 days to my phone calendar", "30 दिन फ़ोन कैलेंडर में जोड़ें")}
            </button>
          </div>
        </>
      )}
      {message && (
        <div className="mt-3">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      )}
    </section>
  );
}

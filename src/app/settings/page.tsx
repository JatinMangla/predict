"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Notice, PageHeader, SectionTitle, Segmented, Spinner } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { getSetting, setSetting } from "@/lib/db";
import { fmtCost, fmtDuration, fmtUntil } from "@/lib/aiClient";
import { useAiQuota } from "@/lib/useAiQuota";
import type { ImportResult } from "@/lib/backup";
import { checkGeminiKey, getGeminiKey, setGeminiKey } from "@/lib/geminiKey";
import { UseMyLocationButton } from "@/components/UseMyLocation";
import { ReminderPanel } from "@/components/ReminderPanel";
import { CitySearch } from "@/components/forms/CitySearch";
import { useCurrentPlace, setCurrentPlace } from "@/lib/place";

type Outcome = { tone: "good" | "error"; text: string; details?: string[] };

/** Loaded after the page: it brings the validation library with it */
const loadBackup = () => import("@/lib/backup");

export default function SettingsPage() {
  const { t, lang, setLang } = useI18n();
  const L = useCallback((en: string, hi: string) => (lang === "hi" ? hi : en), [lang]);
  const [theme, setTheme] = useTheme();
  const [chartStyle, setChartStyle] = useState<"north" | "south">("north");
  const { cfg, usage, refresh } = useAiQuota();
  const here = useCurrentPlace();
  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [keyMessage, setKeyMessage] = useState("");
  const [backupAt, setBackupAt] = useState<number | null | undefined>(undefined);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const typed = useRef(false);

  useEffect(() => {
    void getSetting("chartStyle").then((v) => {
      if (v === "south" || v === "north") setChartStyle(v);
    });
    // Read the stored key once; quota refreshes must not overwrite typing
    void getGeminiKey().then((v) => {
      if (!typed.current) setKeyInput(v);
    });
    void loadBackup().then((m) => m.lastBackupAt()).then(setBackupAt).catch(() => setBackupAt(null));
  }, []);

  const saveChartStyle = (s: "north" | "south") => {
    setChartStyle(s);
    void setSetting("chartStyle", s);
  };

  const saveKey = async (value: string) => {
    let key: string;
    try {
      key = await setGeminiKey(value);
    } catch {
      setKeyMessage(L("This browser didn't let the key be saved. Check that site storage is allowed.", "ब्राउज़र ने कुंजी सहेजने नहीं दी। जाँचें कि साइट स्टोरेज की अनुमति है।"));
      return;
    }
    setKeyInput(key);
    typed.current = false;
    if (key) {
      setKeyMessage(L("Key saved. Checking it with Google…", "कुंजी सहेजी गई। Google से जाँच हो रही है…"));
      const result = await checkGeminiKey(key);
      setKeyMessage(
        {
          ok: L("Key saved, and Google accepts it. Readings will use it.", "कुंजी सहेजी गई और Google ने इसे स्वीकार किया। फलादेश में इसी का उपयोग होगा।"),
          rejected: L(
            "Key saved, but Google refused it. Copy the whole key again from aistudio.google.com/apikey, or create a new one.",
            "कुंजी सहेजी गई, पर Google ने इसे अस्वीकार किया। aistudio.google.com/apikey से पूरी कुंजी फिर कॉपी करें या नई बनाएँ।"
          ),
          "signed-out": L("Key saved. Sign in again to check it.", "कुंजी सहेजी गई। जाँचने के लिए फिर साइन इन करें।"),
          unknown: L("Key saved. Google couldn't be reached to check it.", "कुंजी सहेजी गई। जाँच के लिए Google से संपर्क नहीं हो सका।"),
        }[result]
      );
    } else {
      setKeyMessage(L("Key removed.", "कुंजी हटाई गई।"));
    }
    // A different key means a different quota — re-read the figures
    await refresh();
  };

  const exportData = async () => {
    setOutcome(null);
    try {
      const m = await loadBackup();
      await m.downloadBackup();
      setBackupAt(await m.lastBackupAt());
    } catch {
      setOutcome({
        tone: "error",
        text: L("The backup could not be made. Try again.", "बैकअप नहीं बन सका। दोबारा प्रयास करें।"),
      });
    }
  };

  const summary = (r: ImportResult): Outcome => ({
    tone: r.problems.length ? "error" : "good",
    text:
      L(
        `Added ${r.profiles} kundli, ${r.answers} saved answers, ${r.readings} readings, ${r.predictions} journal entries and ${r.settings} settings.`,
        `${r.profiles} कुंडली, ${r.answers} सहेजे उत्तर, ${r.readings} फल, ${r.predictions} डायरी प्रविष्टियाँ और ${r.settings} सेटिंग्स जोड़ी गईं।`
      ) +
      (r.problems.length
        ? L(
            ` ${r.problems.length} rows were skipped. Everything else is in.`,
            ` ${r.problems.length} पंक्तियाँ छोड़ी गईं। बाकी सब जुड़ गया।`
          )
        : ""),
    details: r.problems.slice(0, 10).map((p) => `${p.table} ${p.row}: ${p.message}`),
  });

  const importData = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true);
    setOutcome(null);
    try {
      const m = await loadBackup();
      setOutcome(summary(await m.importBackup(JSON.parse(await file.text()))));
    } catch (err) {
      setOutcome({
        tone: "error",
        text:
          err instanceof Error && err.message === "newer-version"
            ? L(
                "This backup comes from a newer version of the app. Reload the app, then import again.",
                "यह बैकअप ऐप के नए संस्करण का है। ऐप दोबारा लोड करके फिर आयात करें।"
              )
            : L(
                "Nothing was imported: this file is not a Kundli Predict backup. Choose the .json file you exported.",
                "कुछ भी आयात नहीं हुआ: यह Kundli Predict का बैकअप नहीं है। निर्यात की गई .json फ़ाइल चुनें।"
              ),
      });
    }
    setBusy(false);
    input.value = "";
  };

  const aiConfigured =
    cfg !== null && (cfg.serverClaude || cfg.serverGemini || cfg.geminiKey.length > 0);

  // Only shown once Claude has actually answered once and reported its headers
  const claudeRemaining = usage?.claude?.requestsRemaining ?? null;

  const section = "card p-5";
  const stat = "rounded-lg border border-(--color-line) p-3";
  const soft = "text-xs text-(--color-ink-soft)";

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl space-y-4">
        <PageHeader title={t("settings")} />

        <section className={section}>
          <SectionTitle>{L("Appearance", "रूप")}</SectionTitle>
          <div className="space-y-3">
            {[
              {
                label: t("language"),
                control: (
                  <Segmented
                    label={t("language")}
                    value={lang}
                    onChange={setLang}
                    options={[
                      { value: "en", label: "English" },
                      { value: "hi", label: "हिंदी" },
                    ]}
                  />
                ),
              },
              {
                label: L("Theme", "थीम"),
                control: (
                  <Segmented
                    label={L("Theme", "थीम")}
                    value={theme}
                    onChange={setTheme}
                    options={[
                      { value: "system", label: L("System", "सिस्टम") },
                      { value: "light", label: L("Light", "हल्की") },
                      { value: "dark", label: L("Dark", "गहरी") },
                    ]}
                  />
                ),
              },
              {
                label: t("chartStyle"),
                control: (
                  <Segmented
                    label={t("chartStyle")}
                    value={chartStyle}
                    onChange={saveChartStyle}
                    options={[
                      { value: "north", label: t("northIndian") },
                      { value: "south", label: t("southIndian") },
                    ]}
                  />
                ),
              },
            ].map((r) => (
              <div key={r.label} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm">{r.label}</span>
                {r.control}
              </div>
            ))}
          </div>
        </section>

        {/* Where the user is now — drives sunrise-based timings */}
        <section className={section}>
          <SectionTitle>{L("Where you are now", "आप अभी कहाँ हैं")}</SectionTitle>
          <label htmlFor="current-place" className={`mb-2 block ${soft}`}>
            {L(
              "Rahu Kaal, Abhijit, choghadiya, panchang and day scores follow local sunrise, so use your location or choose the city you are in now, not your birth place.",
              "राहु काल, अभिजीत, चौघड़िया, पंचांग और दिन-फल स्थानीय सूर्योदय से बनते हैं, इसलिए जन्म स्थान नहीं, अपना वर्तमान शहर चुनें।"
            )}
          </label>
          <div className="mb-3">
            <UseMyLocationButton />
          </div>
          <CitySearch id="current-place" value={here?.place ?? ""} onPick={(c) => void setCurrentPlace(c)} />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className={soft}>
              {here
                ? `${here.place} · ${here.latitude.toFixed(2)}°, ${here.longitude.toFixed(2)}°`
                : L("Not set. Each kundli's birth place is used.", "सेट नहीं। हर कुंडली का जन्म स्थान प्रयोग होता है।")}
            </p>
            {here && (
              <button type="button" onClick={() => void setCurrentPlace(null)} className="btn">
                {L("Clear place", "स्थान हटाएँ")}
              </button>
            )}
          </div>
        </section>

        <ReminderPanel />

        <section className={`${section} space-y-5`}>
          <div>
            <SectionTitle>{t("aiStatus")}</SectionTitle>
            {cfg === null ? (
              <Spinner label={t("aiChecking")} />
            ) : (
              <p className="text-sm">
                {aiConfigured
                  ? `${t("aiConfigured")} (${[
                      cfg.serverClaude && "Claude",
                      (cfg.serverGemini || cfg.geminiKey) && "Gemini",
                    ]
                      .filter(Boolean)
                      .join(" + ")})`
                  : t("aiNotConfigured")}
              </p>
            )}
          </div>

          {/* Real Gemini free-quota meter — the anti-surprise-bill display */}
          {usage && (
            <div>
              <div className="grid gap-3 text-sm sm:grid-cols-2">
                <div className={stat}>
                  <p className={soft}>{t("aiUsageToday")}</p>
                  <p
                    className={`mt-1 text-lg font-semibold ${
                      usage.geminiRemaining <= 0 ? "text-(--color-caution)" : "accent-text"
                    }`}
                  >
                    {usage.geminiRemaining}/{usage.geminiLimit}{" "}
                    <span className="text-xs font-normal">{t("freeCallsLeft")}</span>
                  </p>
                  <p className={soft}>{fmtCost(usage.costTodayUsd)}</p>
                  {usage.resetAt !== null && (
                    <p className={soft}>
                      {t("quotaResetsIn")} {fmtUntil(usage.resetAt)}
                    </p>
                  )}
                </div>
                <div className={stat}>
                  <p className={soft}>{t("aiCost30d")}</p>
                  <p className="accent-text mt-1 text-lg font-semibold">{fmtCost(usage.cost30dUsd)}</p>
                  <p className={soft}>Gemini = {t("free")}</p>
                </div>
              </div>

              {/* Anthropic reports its real remaining limits on every response */}
              {claudeRemaining !== null && (
                <p className={`mt-2 ${soft}`}>
                  Claude: {claudeRemaining}
                  {usage.claude?.requestsLimit != null ? `/${usage.claude.requestsLimit}` : ""}{" "}
                  {t("requestsRemaining")}
                </p>
              )}

              <p className={`mt-2 ${soft}`}>{t("quotaNote")}</p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className={soft}>
                  {usage.syncedAt === 0
                    ? t("quotaNeverSynced")
                    : `${t("quotaSynced")} ${fmtDuration(Date.now() - usage.syncedAt)} ${t("ago")}`}
                </p>
                <button type="button" onClick={() => void refresh()} className="btn">
                  {t("refresh")}
                </button>
              </div>
            </div>
          )}

          {/* Free Gemini key, stored locally */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void saveKey(keyInput);
            }}
          >
            <label htmlFor="gemini-key" className="mb-1 block text-sm">
              {t("geminiKeyLocal")}
            </label>
            <p id="gemini-key-note" className={`mb-2 ${soft}`}>
              {t("geminiKeyNote")}
            </p>
            <input
              id="gemini-key"
              type={showKey ? "text" : "password"}
              value={keyInput}
              onChange={(e) => {
                typed.current = true;
                setKeyInput(e.target.value);
                setKeyMessage("");
              }}
              placeholder="AIza…"
              autoComplete="off"
              spellCheck={false}
              aria-describedby="gemini-key-note"
              className="field"
            />
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="submit" className="btn btn-primary">
                {L("Save key", "कुंजी सहेजें")}
              </button>
              <button type="button" onClick={() => setShowKey(!showKey)} aria-pressed={showKey} className="btn">
                {L("Show key", "कुंजी दिखाएँ")}
              </button>
              {cfg?.geminiKey || keyInput ? (
                <button type="button" onClick={() => void saveKey("")} className="btn btn-danger">
                  {L("Remove key", "कुंजी हटाएँ")}
                </button>
              ) : null}
            </div>
            <p role="status" className={`mt-1 ${soft}`}>
              {keyMessage}
            </p>
          </form>
        </section>

        <section className={section}>
          <SectionTitle>{L("Backup", "बैकअप")}</SectionTitle>
          <p className={soft}>
            {L(
              "Kundlis, saved answers and settings live only in this browser. The backup file holds them all, except your API key.",
              "कुंडलियाँ, सहेजे उत्तर और सेटिंग्स केवल इसी ब्राउज़र में हैं। बैकअप फ़ाइल में API कुंजी छोड़कर सब कुछ होता है।"
            )}
          </p>
          <p className="mt-2 text-sm">
            {backupAt === undefined
              ? ""
              : backupAt === null
                ? L(
                    "No backup made yet. Export one and keep it somewhere safe.",
                    "अभी तक कोई बैकअप नहीं बना। एक निर्यात करके सुरक्षित रखें।"
                  )
                : `${L("Last backup", "पिछला बैकअप")}: ${new Date(backupAt).toLocaleDateString(
                    lang === "hi" ? "hi-IN" : "en-IN",
                    { day: "numeric", month: "long", year: "numeric" }
                  )}`}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => void exportData()} className="btn btn-primary">
              {t("exportData")}
            </button>
            <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="btn">
              {t("importData")}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => void importData(e)}
            />
          </div>
          {busy && (
            <div className="mt-3">
              <Spinner label={L("Importing…", "आयात हो रहा है…")} />
            </div>
          )}
          {outcome && (
            <div className="mt-3">
              <Notice tone={outcome.tone}>
                <p>{outcome.text}</p>
                {outcome.details && outcome.details.length > 0 && (
                  <ul className={`mt-1 list-disc pl-5 ${soft}`}>
                    {outcome.details.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                )}
              </Notice>
            </div>
          )}
        </section>

        <div className="flex justify-end">
          <a href="/api/auth/signout" className="btn btn-danger">
            {t("signOut")}
          </a>
        </div>
      </div>
    </AppShell>
  );
}

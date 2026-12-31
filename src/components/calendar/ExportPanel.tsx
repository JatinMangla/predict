"use client";

import { useEffect, useRef, useState } from "react";
import { Notice, Segmented, Spinner } from "@/components/ui";
import { buildIcs } from "@/lib/ics";
import type { Place } from "@/lib/place";
import { useI18n } from "@/lib/i18n";
import type { Personal } from "./DayDetails";
import { calendarEvents, type ExportChoice } from "./exportEvents";
import { downloadIcs } from "./download";
import { fmtYmd, isoDate, type Ymd } from "./dates";

export function ExportPanel({
  year,
  month,
  today,
  place,
  personal,
}: {
  year: number;
  month: number;
  today: Ymd;
  place: Place;
  personal?: Personal;
}) {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const [range, setRange] = useState<"month" | "year">("month");
  const [choice, setChoice] = useState<ExportChoice>({ festivals: true, rahuKaal: false, goodDays: false });
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<{ tone: "good" | "info" | "error"; text: string } | null>(null);
  const gone = useRef(false);

  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);

  const shown = fmtYmd({ year, month, day: 1 }, lang, { month: "long", year: "numeric" });
  const options: [keyof ExportChoice, string][] = [
    ["festivals", L("Festivals", "त्योहार")],
    ["rahuKaal", L(`Daily Rahu Kaal (${shown} only)`, `प्रतिदिन राहु काल (केवल ${shown})`)],
  ];
  if (personal) options.push(["goodDays", L("Favourable days", "अनुकूल दिन")]);

  const run = async () => {
    setResult(null);
    setProgress(0);
    try {
      const common = { place, lang, personal, cancelled: () => gone.current };
      const events = await calendarEvents({
        ...common,
        from: range === "month" ? { year, month } : today,
        months: range === "month" ? 1 : 13,
        notBefore: range === "month" ? undefined : isoDate(today),
        choice: { ...choice, rahuKaal: range === "month" && choice.rahuKaal },
        onProgress: setProgress,
      });
      // 13 calendar months cover a year from today; trim the far end
      const limit = isoDate({ ...today, year: today.year + 1 });
      const kept = range === "year" ? events.filter((e) => !("date" in e) || e.date < limit) : events;
      if (range === "year" && choice.rahuKaal) {
        kept.push(
          ...(await calendarEvents({
            ...common,
            from: { year, month },
            months: 1,
            choice: { festivals: false, goodDays: false, rahuKaal: true },
          }))
        );
      }
      if (gone.current) return;
      if (!kept.length) {
        setResult({ tone: "info", text: L("Nothing to add for this choice.", "इस चयन में जोड़ने को कुछ नहीं है।") });
      } else {
        const stem = range === "month" ? isoDate({ year, month, day: 1 }).slice(0, 7) : "12-months";
        downloadIcs(
          `panchang-${stem}.ics`,
          buildIcs(kept, { now: Date.now(), name: L("Panchang", "पंचांग") })
        );
        setResult({
          tone: "good",
          text: L(
            `${kept.length} events saved. Open the downloaded file to add them.`,
            `${kept.length} घटनाएँ सहेजी गईं। जोड़ने के लिए डाउनलोड की गई फ़ाइल खोलें।`
          ),
        });
      }
    } catch (e) {
      setResult({ tone: "error", text: e instanceof Error ? e.message : String(e) });
    }
    setProgress(null);
  };

  return (
    <details className="card no-print px-4 py-1">
      <summary className="flex min-h-11 items-center font-semibold">
        {L("Add to my calendar", "अपने कैलेंडर में जोड़ें")}
      </summary>
      <div className="space-y-3 pt-1 pb-3 text-sm">
        <Segmented
          label={L("Period", "अवधि")}
          value={range}
          onChange={setRange}
          options={[
            { value: "month", label: shown },
            { value: "year", label: L("Next 12 months", "अगले 12 महीने") },
          ]}
        />
        <fieldset>
          <legend className="sr-only">{L("What to add", "क्या जोड़ें")}</legend>
          {options.map(([key, label]) => (
            <label key={key} className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                className="h-5 w-5 accent-(--accent)"
                checked={choice[key]}
                onChange={(e) => setChoice((c) => ({ ...c, [key]: e.target.checked }))}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <button
          type="button"
          className="btn btn-primary min-h-11"
          onClick={run}
          disabled={progress !== null || !options.some(([k]) => choice[k])}
        >
          {L("Download calendar file", "कैलेंडर फ़ाइल डाउनलोड करें")}
        </button>
        {progress !== null && (
          <div>
            <Spinner label={L(`Working, month ${progress + 1}`, `तैयार हो रहा है, महीना ${progress + 1}`)} />
          </div>
        )}
        {result && <Notice tone={result.tone}>{result.text}</Notice>}
      </div>
    </details>
  );
}

"use client";

import type { FavourableWindow } from "@/lib/astro/favourableWindows";
import { useI18n } from "@/lib/i18n";
import { fmtDate, fmtTime, planetName } from "@/lib/format";
import { useL } from "./useL";

const TONE = {
  excellent: "text-(--color-good)",
  good: "text-(--color-good)",
  mixed: "text-(--color-mixed)",
  avoid: "text-(--color-caution)",
} as const;

/** One scored day: the date and score first, then clock times, then why */
export function DayRow({ w, timezone }: { w: FavourableWindow; timezone: string }) {
  const { t, lang } = useI18n();
  const L = useL();
  const rating = {
    excellent: L("Excellent", "उत्तम"),
    good: L("Good", "अच्छा"),
    mixed: L("Mixed", "मिश्रित"),
    avoid: L("Avoid", "टालें"),
  }[w.rating];
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium">
          {fmtDate(w.dayStartMs + 43200000, lang, { weekday: "short" })}
        </span>
        <span className={`text-sm font-semibold ${TONE[w.rating]}`}>
          {rating} · {w.score}/100
        </span>
      </div>
      <div className="mt-1 text-sm">
        {w.bestFrom !== undefined && w.rating !== "avoid" && (
          <p>
            {L("Best time", "शुभ समय")}: {fmtTime(w.bestFrom, lang, timezone)} – {fmtTime(w.bestTo!, lang, timezone)}
          </p>
        )}
        {w.avoidFrom !== undefined && (
          <p>
            {t("rahuKaal")}: {fmtTime(w.avoidFrom, lang, timezone)} – {fmtTime(w.avoidTo!, lang, timezone)}
          </p>
        )}
      </div>
      <p className="mt-1 text-xs text-(--color-ink-soft)">
        {lang === "hi" ? w.taraName.hi : w.taraName.en} · {t("yourHouse")} {w.moonHouseFromLagna}
        {w.dashaSupports && w.dashaLord
          ? ` · ${L("period supports", "दशा सहायक")}: ${planetName(w.dashaLord, lang)}`
          : ""}
        {w.festivals.length > 0 && ` · ${(lang === "hi" ? w.festivals[0].hi : w.festivals[0].en).split(" · ")[0]}`}
      </p>
    </li>
  );
}

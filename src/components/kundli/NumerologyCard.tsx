"use client";

import type { NumerologyResult } from "@/lib/astro/types";
import { useI18n } from "@/lib/i18n";
import {
  NUMBER_PROFILES,
  MASTER_MEANINGS,
} from "@/lib/interpret/kb/numerologyMeanings";

function Num({ label, value }: { label: string; value?: number }) {
  if (!value) return null;
  return (
    <div className="card p-4">
      <p className="accent-text font-display text-4xl leading-none">{value}</p>
      <p className="mt-2 text-sm text-(--color-ink-soft)">{label}</p>
    </div>
  );
}

export function NumerologyCard({ numerology }: { numerology: NumerologyResult }) {
  const { t, lang } = useI18n();
  const bd = NUMBER_PROFILES[numerology.birthdayNumber];
  const lp = NUMBER_PROFILES[numerology.lifePathNumber];
  const pick = (b: { en: string; hi: string }) => (lang === "hi" ? b.hi : b.en);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Num label={t("birthdayNumber")} value={numerology.birthdayNumber} />
        <Num label={t("lifePathNumber")} value={numerology.lifePathNumber} />
        <Num label={t("expressionNumber")} value={numerology.expressionNumber} />
        <Num label={t("soulUrgeNumber")} value={numerology.soulUrgeNumber} />
        <Num label={t("personalYear")} value={numerology.personalYear} />
        <Num label={t("personalMonth")} value={numerology.personalMonth} />
      </div>

      {bd && (
        <div className="card p-5">
          <h3 className="mb-1 text-base font-semibold">
            {t("birthdayNumber")} {numerology.birthdayNumber} · {t("rulingPlanet")}: {pick(bd.planet)}
          </h3>
          <p className="text-sm leading-relaxed">{pick(bd.traits)}</p>
          <div className="mt-3 grid gap-2 text-sm text-(--color-ink-soft) sm:grid-cols-2">
            <p>
              <span className="accent-text">{t("luckyColors")}:</span> {pick(bd.luckyColors)}
            </p>
            <p>
              <span className="accent-text">{t("luckyDays")}:</span> {pick(bd.luckyDays)}
            </p>
          </div>
        </div>
      )}

      {lp && numerology.lifePathNumber !== numerology.birthdayNumber && (
        <div className="card p-5">
          <h3 className="mb-1 text-base font-semibold">
            {t("lifePathNumber")} {numerology.lifePathNumber} · {t("rulingPlanet")}: {pick(lp.planet)}
          </h3>
          <p className="text-sm leading-relaxed">{pick(lp.traits)}</p>
        </div>
      )}

      {numerology.lifePathMaster && MASTER_MEANINGS[numerology.lifePathMaster] && (
        <div className="card accent-bg p-5">
          <p className="text-sm leading-relaxed">
            {pick(MASTER_MEANINGS[numerology.lifePathMaster])}
          </p>
        </div>
      )}
    </div>
  );
}

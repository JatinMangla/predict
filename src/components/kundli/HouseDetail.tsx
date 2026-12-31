"use client";

// What one house of the birth chart holds: its sign, where its lord sits,
// the planets in it and the planets aspecting it.

import type { Kundli } from "@/lib/astro/types";
import { ASPECTS, SIGN_LORDS } from "@/lib/astro/constants";
import { HOUSE_DOMAINS, ordinal } from "@/lib/interpret/kb/core";
import { fmtDegInSign, planetName, signName } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export function HouseDetail({ kundli, house }: { kundli: Kundli; house: number }) {
  const { t, lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const sign = (kundli.lagna.sign + house - 1) % 12;
  const lordId = SIGN_LORDS[sign];
  const lord = kundli.planets.find((p) => p.id === lordId)!;
  const inside = kundli.planets.filter((p) => p.house === house);
  const aspecting = kundli.planets.filter((p) =>
    (ASPECTS[p.id] ?? []).some((n) => ((p.house - 1 + n - 1) % 12) + 1 === house)
  );

  return (
    <section className="card p-5" aria-live="polite">
      <h2 className="text-lg font-semibold">
        {L(`${ordinal(house)} house`, `भाव ${house}`)}, {signName(sign, lang)}
      </h2>
      <p className="mt-1 max-w-prose text-sm text-(--color-ink-soft)">{HOUSE_DOMAINS[house - 1][lang]}</p>
      <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-(--color-ink-soft)">{L("Lord", "स्वामी")}</dt>
          <dd className="font-medium">
            {planetName(lordId, lang)}, {L(`in the ${ordinal(lord.house)} house`, `भाव ${lord.house} में`)} (
            {t(lord.dignity as never)})
          </dd>
        </div>
        <div>
          <dt className="text-(--color-ink-soft)">{L("Planets here", "यहाँ स्थित ग्रह")}</dt>
          <dd className="font-medium">
            {inside.length
              ? inside.map((p) => `${planetName(p.id, lang)} ${fmtDegInSign(p.degInSign)}`).join(", ")
              : L("None", "कोई नहीं")}
          </dd>
        </div>
        <div>
          <dt className="text-(--color-ink-soft)">{L("Aspected by", "दृष्टि")}</dt>
          <dd className="font-medium">
            {aspecting.length ? aspecting.map((p) => planetName(p.id, lang)).join(", ") : L("None", "कोई नहीं")}
          </dd>
        </div>
      </dl>
    </section>
  );
}

"use client";

import type { Kundli } from "@/lib/astro/types";
import { planetReading } from "@/lib/interpret/reading";
import { planetName, signName } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { PlanetTable } from "./PlanetTable";

export function PlanetsPanel({ kundli }: { kundli: Kundli }) {
  const { t, lang } = useI18n();
  return (
    <div className="space-y-6">
      <PlanetTable kundli={kundli} />
      <dl className="grid gap-x-8 gap-y-5 md:grid-cols-2">
        {kundli.planets.map((p) => (
          <div key={p.id}>
            <dt className="font-semibold">
              {planetName(p.id, lang)}{" "}
              <span className="font-normal text-(--color-ink-soft)">
                {signName(p.sign, lang)}, {t("house")} {p.house}
              </span>
            </dt>
            <dd className="mt-1 max-w-prose text-sm">{planetReading(p)[lang]}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

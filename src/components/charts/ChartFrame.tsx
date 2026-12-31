import type { ReactNode } from "react";
import type { VargaChart } from "@/lib/astro/types";
import { planetName, signName } from "@/lib/format";
import type { Lang } from "@/lib/i18n";

export interface ChartProps {
  chart: VargaChart;
  lagnaSign: number;
  title?: string;
  /** highlighted house (1–12) */
  selected?: number | null;
  /** makes the houses selectable */
  onSelect?: (house: number) => void;
}

/** The chart in words, for screen readers */
export function chartLabel(chart: VargaChart, title: string | undefined, lang: Lang): string {
  const list = chart
    .map((p) => `${p.planet === "Lagna" ? (lang === "hi" ? "लग्न" : "Ascendant") : planetName(p.planet, lang)}: ${signName(p.sign, lang)}`)
    .join(", ");
  return title ? `${title}. ${list}` : list;
}

export function ChartFrame({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <figure className="card p-4">
      {title && <figcaption className="mb-3 text-center text-sm font-semibold">{title}</figcaption>}
      {children}
    </figure>
  );
}

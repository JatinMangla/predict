"use client";

// South Indian chart: fixed 4×4 grid of signs; the lagna cell is marked
// with a diagonal stroke. Planets render inside their sign cells.

import { memo } from "react";
import type { VargaChart } from "@/lib/astro/types";
import { planetAbbr, planetName, signName } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { ChartFrame, chartLabel, type ChartProps } from "./ChartFrame";

/** Grid cells (col,row) for signs 0–11 (Aries..Pisces), classic layout */
const SIGN_CELL: [number, number][] = [
  [1, 0], [2, 0], [3, 0], [3, 1], [3, 2], [3, 3],
  [2, 3], [1, 3], [0, 3], [0, 2], [0, 1], [0, 0],
];

const CELL = 100;

export const SouthIndianChart = memo(function SouthIndianChart({
  chart,
  lagnaSign,
  title,
  selected,
  onSelect,
}: ChartProps) {
  const { lang } = useI18n();
  const bySign: VargaChart[] = Array.from({ length: 12 }, () => []);
  for (const pos of chart) if (pos.planet !== "Lagna") bySign[pos.sign].push(pos);

  return (
    <ChartFrame title={title}>
      <svg
        viewBox="-1 -1 402 402"
        className="mx-auto w-full max-w-md"
        role={onSelect ? "group" : "img"}
        aria-label={chartLabel(chart, title, lang)}
      >
        {SIGN_CELL.map(([cx, cy], sign) => {
          const x = cx * CELL;
          const y = cy * CELL;
          const house = ((sign - lagnaSign + 12) % 12) + 1;
          const planets = bySign[sign];
          const names = planets.map((p) => planetName(p.planet as never, lang)).join(", ");
          return (
            <g key={sign}>
              <rect
                x={x}
                y={y}
                width={CELL}
                height={CELL}
                fill={selected === house ? "var(--accent-soft)" : "transparent"}
                stroke="var(--accent)"
                strokeWidth="1.25"
                {...(onSelect && {
                  role: "button",
                  tabIndex: 0,
                  "aria-pressed": selected === house,
                  "aria-label": `${lang === "hi" ? "भाव" : "House"} ${house}, ${signName(sign, lang)}${names && `: ${names}`}`,
                  onClick: () => onSelect(house),
                  onKeyDown: (e: React.KeyboardEvent) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelect(house);
                    }
                  },
                })}
              />
              <g pointerEvents="none" aria-hidden>
                {sign === lagnaSign && (
                  <line x1={x + CELL - 24} y1={y} x2={x + CELL} y2={y + 24} stroke="var(--accent)" strokeWidth="1.5" />
                )}
                <text x={x + 7} y={y + 18} fontSize="12" fill="var(--color-ink-soft)">
                  {signName(sign, lang).slice(0, lang === "hi" ? 5 : 3)}
                </text>
                {planets.map((p, j) => (
                  <text
                    key={p.planet}
                    x={x + 20 + (j % 3) * 30}
                    y={y + 45 + Math.floor(j / 3) * 20}
                    textAnchor="middle"
                    fontSize="15"
                    fontWeight="600"
                    fill="var(--color-ink)"
                  >
                    {planetAbbr(p.planet as never, lang)}
                  </text>
                ))}
              </g>
            </g>
          );
        })}
      </svg>
    </ChartFrame>
  );
});

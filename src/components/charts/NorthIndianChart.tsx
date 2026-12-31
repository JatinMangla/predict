"use client";

// Classic North Indian (diamond) chart. Houses are fixed positions;
// the sign number rotates with the lagna. Planets render inside houses.

import { memo } from "react";
import type { VargaChart } from "@/lib/astro/types";
import { planetAbbr, planetName, signName } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { ChartFrame, chartLabel, type ChartProps } from "./ChartFrame";

const S = 400;

/** Centroid label positions for houses 1–12 (anti-clockwise from top diamond) */
const HOUSE_POS: [number, number][] = [
  [200, 105], [100, 48], [46, 100], [95, 200], [46, 300], [100, 352],
  [200, 295], [300, 352], [354, 300], [305, 200], [354, 100], [300, 48],
];

/** Where the small sign-number sits within each house */
const SIGN_POS: [number, number][] = [
  [200, 175], [55, 18], [16, 55], [160, 200], [16, 345], [55, 382],
  [200, 225], [345, 382], [384, 345], [240, 200], [384, 55], [345, 18],
];

/** Outline of each house, used for the fill and as the click target */
const HOUSE_SHAPE = [
  "200,0 300,100 200,200 100,100",
  "0,0 200,0 100,100",
  "0,0 100,100 0,200",
  "100,100 200,200 100,300 0,200",
  "0,200 100,300 0,400",
  "0,400 100,300 200,400",
  "200,200 300,300 200,400 100,300",
  "200,400 300,300 400,400",
  "400,400 300,300 400,200",
  "300,100 400,200 300,300 200,200",
  "400,200 300,100 400,0",
  "200,0 400,0 300,100",
];

function planetsByHouse(chart: VargaChart, lagnaSign: number) {
  const byHouse: VargaChart[] = Array.from({ length: 12 }, () => []);
  for (const pos of chart) {
    if (pos.planet !== "Lagna") byHouse[(pos.sign - lagnaSign + 12) % 12].push(pos);
  }
  return byHouse;
}

export const NorthIndianChart = memo(function NorthIndianChart({
  chart,
  lagnaSign,
  title,
  selected,
  onSelect,
}: ChartProps) {
  const { lang } = useI18n();
  const byHouse = planetsByHouse(chart, lagnaSign);

  return (
    <ChartFrame title={title}>
      <svg
        viewBox={`-1 -1 ${S + 2} ${S + 2}`}
        className="mx-auto w-full max-w-md"
        role={onSelect ? "group" : "img"}
        aria-label={chartLabel(chart, title, lang)}
      >
        {HOUSE_SHAPE.map((points, i) => {
          const house = i + 1;
          const sign = (lagnaSign + i) % 12;
          const names = byHouse[i].map((p) => planetName(p.planet as never, lang)).join(", ");
          return (
            <polygon
              key={house}
              points={points}
              stroke="var(--accent)"
              strokeWidth="1.25"
              fill={selected === house ? "var(--accent-soft)" : "transparent"}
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
          );
        })}
        <g pointerEvents="none" aria-hidden>
          {HOUSE_POS.map(([x, y], i) => {
            const planets = byHouse[i];
            const rows = Math.ceil(planets.length / 3);
            return (
              <g key={i}>
                <text x={SIGN_POS[i][0]} y={SIGN_POS[i][1] + 4} textAnchor="middle" fontSize="12" fill="var(--color-ink-soft)">
                  {((lagnaSign + i) % 12) + 1}
                </text>
                {planets.map((p, j) => {
                  const row = Math.floor(j / 3);
                  const inRow = Math.min(planets.length - row * 3, 3);
                  return (
                    <text
                      key={p.planet}
                      x={x + ((j % 3) - (inRow - 1) / 2) * 27}
                      y={y + row * 17 - ((rows - 1) * 17) / 2 + 4}
                      textAnchor="middle"
                      fontSize="15"
                      fontWeight="600"
                      fill="var(--color-ink)"
                    >
                      {planetAbbr(p.planet as never, lang)}
                    </text>
                  );
                })}
              </g>
            );
          })}
        </g>
      </svg>
    </ChartFrame>
  );
});

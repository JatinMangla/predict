// The heavy scans behind src/lib/astroTasks.ts, shared by the Web Worker and
// its direct-call fallback. Arguments and results are plain cloneable data.

import type { Kundli, PlanetId } from "./types";
import { personalDayWindows } from "./favourableWindows";
import { runPrecisionFunnel, type TimeScope } from "./precisionTiming";
import { findTransitEvents } from "./transits";
import { shaniTimeline } from "./advanced";

export interface Where {
  latitude: number;
  longitude: number;
  /** IANA zone the days and clock times belong to */
  timezone: string;
}

export const TASKS = {
  dayWindows: (
    kundli: Kundli,
    houses: number[],
    karakas: PlanetId[],
    fromMs: number,
    days: number,
    where: Where
  ) => personalDayWindows(kundli, houses, karakas, fromMs, days, where.timezone, where),
  funnel: (kundli: Kundli, houses: number[], karakas: PlanetId[], scope: TimeScope, where: Where) =>
    runPrecisionFunnel(kundli, houses, karakas, scope, where.timezone, where),
  transitEvents: (fromMs: number, toMs: number) => findTransitEvents(fromMs, toMs),
  shani: (moonSign: number, fromMs: number, toMs: number) => shaniTimeline(moonSign, fromMs, toMs),
};

export type TaskName = keyof typeof TASKS;

export interface TaskRequest {
  id: number;
  name: TaskName;
  args: unknown[];
}

export type TaskResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: { name: string; message: string } };

export function runTask(name: TaskName, args: unknown[]): unknown {
  return (TASKS[name] as (...a: unknown[]) => unknown)(...args);
}

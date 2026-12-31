// Promise API for the heavy astronomy scans. Pages call these instead of the
// engine directly, so the scan runs off the main thread in a Web Worker. Where
// there is no Worker (tests, SSR) or it cannot start, the call runs directly.

import type { Kundli, PlanetId } from "./astro/types";
import type { FavourableWindow } from "./astro/favourableWindows";
import type { PrecisionFunnel, TimeScope } from "./astro/precisionTiming";
import type { TransitEvent } from "./astro/transits";
import type { shaniTimeline } from "./astro/advanced";
import { runTask, type TaskName, type TaskResponse, type Where } from "./astro/tasks";

export type { Where };

interface Pending {
  name: TaskName;
  args: unknown[];
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
}

let worker: Worker | null = null;
let ready = false;
/** set once the worker proves unable to start; no retries after that */
let unavailable = false;
let nextId = 0;
const pending = new Map<number, Pending>();

function runDirect({ name, args, resolve, reject }: Pending): void {
  try {
    resolve(runTask(name, args));
  } catch (e) {
    reject(e);
  }
}

function dropWorker(reason: string): void {
  const started = ready;
  worker?.terminate();
  worker = null;
  ready = false;
  const waiting = [...pending.values()];
  pending.clear();
  if (started) {
    // it crashed while working: report it, and start afresh next time
    for (const p of waiting) p.reject(new Error(reason));
  } else {
    unavailable = true;
    for (const p of waiting) runDirect(p);
  }
}

function getWorker(): Worker | null {
  if (worker) return worker;
  if (unavailable || typeof Worker === "undefined") return null;
  try {
    worker = new Worker(new URL("./astro.worker.ts", import.meta.url), { type: "module" });
  } catch {
    unavailable = true;
    return null;
  }
  worker.onmessage = ({ data }: MessageEvent<TaskResponse | { ready: true }>) => {
    ready = true;
    if (!("id" in data)) return;
    const p = pending.get(data.id);
    if (!p) return;
    pending.delete(data.id);
    if (data.ok) return p.resolve(data.result);
    const error = new Error(data.error.message);
    error.name = data.error.name;
    p.reject(error);
  };
  worker.onerror = (e) => dropWorker(e.message || "Astrology worker failed");
  worker.onmessageerror = () => dropWorker("Astrology worker sent an unreadable message");
  return worker;
}

function call<T>(name: TaskName, args: unknown[]): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const task: Pending = { name, args, resolve: resolve as (v: unknown) => void, reject };
    const w = getWorker();
    if (!w) return runDirect(task);
    const id = ++nextId;
    pending.set(id, task);
    try {
      w.postMessage({ id, name, args });
    } catch {
      pending.delete(id); // arguments that cannot be cloned still work here
      runDirect(task);
    }
  });
}

export async function dayWindowsTask(
  kundli: Kundli,
  houses: number[],
  karakas: PlanetId[],
  fromMs: number,
  days: number,
  where: Where
): Promise<FavourableWindow[]> {
  return call("dayWindows", [kundli, houses, karakas, fromMs, days, where]);
}

export async function funnelTask(
  kundli: Kundli,
  houses: number[],
  karakas: PlanetId[],
  scope: TimeScope,
  where: Where
): Promise<PrecisionFunnel> {
  return call("funnel", [kundli, houses, karakas, scope, where]);
}

export async function transitEventsTask(fromMs: number, toMs: number): Promise<TransitEvent[]> {
  return call("transitEvents", [fromMs, toMs]);
}

export async function shaniTask(
  moonSign: number,
  fromMs: number,
  toMs: number
): Promise<ReturnType<typeof shaniTimeline>> {
  return call("shani", [moonSign, fromMs, toMs]);
}

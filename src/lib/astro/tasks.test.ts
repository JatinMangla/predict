// astroTasks: worker protocol, error propagation and the direct-call fallback.

import { describe, it, expect, afterEach, vi } from "vitest";
import { runTask, type TaskRequest } from "./tasks";
import { shaniTimeline } from "./advanced";

const FROM = Date.UTC(2020, 0, 1);
const TO = Date.UTC(2030, 0, 1);

type Behaviour = "ok" | "fail-to-start" | "crash";

function fakeWorker(behaviour: Behaviour) {
  return class {
    onmessage: ((e: { data: unknown }) => void) | null = null;
    onerror: ((e: { message: string }) => void) | null = null;
    onmessageerror: (() => void) | null = null;
    terminate() {}
    postMessage({ id, name, args }: TaskRequest) {
      queueMicrotask(() => {
        if (behaviour === "fail-to-start") return this.onerror?.({ message: "blocked" });
        this.onmessage?.({ data: { ready: true } });
        if (behaviour === "crash") return this.onerror?.({ message: "boom" });
        try {
          this.onmessage?.({ data: { id, ok: true, result: structuredClone(runTask(name, args)) } });
        } catch (e) {
          const { name: n, message } = e as Error;
          this.onmessage?.({ data: { id, ok: false, error: { name: n, message } } });
        }
      });
    }
  };
}

async function load(behaviour?: Behaviour) {
  vi.resetModules();
  if (behaviour) vi.stubGlobal("Worker", fakeWorker(behaviour));
  return import("../astroTasks");
}

afterEach(() => vi.unstubAllGlobals());

describe("astroTasks", () => {
  const expected = shaniTimeline(9, FROM, TO);

  it("calls the engine directly without Worker", async () => {
    const { shaniTask } = await load();
    expect(await shaniTask(9, FROM, TO)).toEqual(expected);
  });

  it("returns the worker's result, matched by request id", async () => {
    const { shaniTask } = await load("ok");
    const [a, b] = await Promise.all([shaniTask(9, FROM, TO), shaniTask(0, FROM, TO)]);
    expect(a).toEqual(expected);
    expect(b).toEqual(shaniTimeline(0, FROM, TO));
  });

  it("falls back to a direct call when the worker fails to start", async () => {
    const { shaniTask } = await load("fail-to-start");
    expect(await shaniTask(9, FROM, TO)).toEqual(expected);
    expect(await shaniTask(9, FROM, TO)).toEqual(expected);
  });

  it("propagates errors from the worker and from a crash", async () => {
    const ok = await load("ok");
    await expect(ok.dayWindowsTask(null as never, [], [], FROM, 1, null as never)).rejects.toThrow();
    const crash = await load("crash");
    await expect(crash.shaniTask(9, FROM, TO)).rejects.toThrow("boom");
  });
});

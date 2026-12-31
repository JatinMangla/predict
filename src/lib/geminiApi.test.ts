import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { firstResponding } from "./geminiApi";

const attempts = ["a", "b", "c"].map((model) => ({ model, waitMs: 25 }));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const never = (signal: AbortSignal) =>
  new Promise<Response>((_, no) => signal.addEventListener("abort", () => no(new Error("aborted"))));
const run = (send: (m: string, s: AbortSignal) => Promise<Response>, client = new AbortController().signal, ms = 3000) =>
  firstResponding(attempts, client, Date.now() + ms, send);
const status = (n: number) => new Response("", { status: n });

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

describe("firstResponding", () => {
  it("replaces overloaded and retired models at once", async () => {
    // With an hour between turns, only an immediate handover can finish
    const patient = attempts.map((x) => ({ ...x, waitMs: 3_600_000 }));
    const hit = await firstResponding(patient, new AbortController().signal, Date.now() + 3000, async (m) =>
      m === "a" ? status(503) : m === "b" ? status(404) : new Response("ok")
    );
    expect(hit!.model).toBe("c");
  });
  it("starts the next beside a silent one, and cancels the loser", async () => {
    const signals: Record<string, AbortSignal> = {};
    const hit = await run((m, s) => ((signals[m] = s), m === "a" ? never(s) : Promise.resolve(new Response("ok"))));
    expect(hit!.model).toBe("b");
    expect([signals.a.aborted, signals.b.aborted, "c" in signals]).toEqual([true, false, false]);
  });
  it("still takes the first model if it wakes up first", async () => {
    const hit = await run(async (m, s) => (m === "a" ? (await wait(40), new Response("ok")) : never(s)));
    expect(hit!.model).toBe("a");
  });
  it("stops at a refused key", async () => {
    for (const code of [400, 401, 403]) {
      const send = vi.fn(async () => status(code));
      expect((await run(send))!.res.status).toBe(code);
      expect(send).toHaveBeenCalledTimes(1);
    }
  });
  it("reports a spent quota only when no other model can answer", async () => {
    expect((await run(async (m) => (m === "a" ? status(429) : new Response("ok"))))!.model).toBe("b");
    expect((await run(async (m) => (m === "a" ? status(429) : new Response("ok"))))!.spent).toEqual(["a"]);
    const all = await run(async () => status(429));
    expect([all!.model, all!.res.status, all!.spent.length]).toEqual(["a", 429, 3]);
    // one spent, the rest only busy: worth asking again soon
    expect(await run(async (m) => (m === "a" ? status(429) : status(503)))).toBeNull();
  });
  it("gives up when all fail, time is up, or the reader leaves", async () => {
    expect(await run(async () => status(503))).toBeNull();
    expect(await run((_, s) => never(s), undefined, 60)).toBeNull();
    const gone = new AbortController();
    setTimeout(() => gone.abort(), 5);
    const send = vi.fn((_: string, s: AbortSignal) => never(s));
    expect(await run(send, gone.signal)).toBeNull();
    await wait(40);
    expect(send).toHaveBeenCalledTimes(1);
  });
});

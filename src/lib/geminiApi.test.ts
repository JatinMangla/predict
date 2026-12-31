import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { firstResponding } from "./geminiApi";

const attempts = ["a", "b", "c"].map((model) => ({ model, waitMs: 30 }));
const never = (signal: AbortSignal) =>
  new Promise<Response>((_, no) => signal.addEventListener("abort", () => no(new Error("aborted"))));
const run = (send: (m: string, s: AbortSignal) => Promise<Response>, client = new AbortController().signal, ms = 5000) =>
  firstResponding(attempts, client, Date.now() + ms, send);

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

describe("firstResponding", () => {
  it("moves past overloaded, retired and silent models", async () => {
    const tried: string[] = [];
    const res = await run(async (m, s) => {
      tried.push(m);
      return m === "a" ? new Response("", { status: 503 }) : m === "b" ? never(s) : new Response("ok");
    });
    expect(tried).toEqual(["a", "b", "c"]);
    expect(await res!.text()).toBe("ok");
  });
  it("stops at a refused key or a spent quota", async () => {
    for (const status of [400, 403, 429]) {
      const send = vi.fn(async () => new Response("", { status }));
      expect((await run(send))!.status).toBe(status);
      expect(send).toHaveBeenCalledTimes(1);
    }
  });
  it("gives up when all are overloaded or time is up", async () => {
    expect(await run(async () => new Response("", { status: 503 }))).toBeNull();
    const send = vi.fn(async (_: string, s: AbortSignal) => never(s));
    expect(await run(send, undefined, 10)).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("stops at once when the reader leaves", async () => {
    const gone = new AbortController();
    const send = vi.fn(async (_: string, s: AbortSignal) => (setTimeout(() => gone.abort(), 5), never(s)));
    expect(await run(send, gone.signal)).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("does not cut off an answer that has started", async () => {
    let seen: AbortSignal | undefined;
    await run(async (_, s) => ((seen = s), new Response("ok")));
    await new Promise((r) => setTimeout(r, 60));
    expect(seen!.aborted).toBe(false);
  });
});

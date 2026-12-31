import { afterEach, describe, expect, it, vi } from "vitest";

const added: Record<string, unknown>[] = [];
vi.mock("./db", () => ({
  db: {
    aiUsage: {
      add: async (r: Record<string, unknown>) => void added.push(r),
      where: () => ({ above: () => ({ toArray: async () => [] }) }),
    },
  },
}));
vi.mock("./kundliSummary", () => ({ buildKundliSummary: () => ({}) }));

import { aiErrorKey, callAi, getUsageSummary, refreshQuota } from "./aiClient";
import { ptDateStr } from "./ptDay";

const cfg = { geminiKey: "", serverClaude: true, serverGemini: true };
const kundli = {} as never;
const ask = (opts = {}) => callAi("a question", kundli, "en", cfg, "standard", opts);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** A stream that yields the given lines, then ends or breaks */
function ndjson(lines: unknown[], breaks = false) {
  const queue = lines.map((l) => new TextEncoder().encode(JSON.stringify(l) + "\n"));
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      const next = queue.shift();
      if (next) c.enqueue(next);
      else if (breaks) c.error(new Error("lost"));
      else c.close();
    },
  });
  return new Response(body, { headers: { "content-type": "application/x-ndjson" } });
}

/** POST returns `res`; the background quota probe fails harmlessly */
const serve = (res: () => Response) =>
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) =>
    init?.method === "POST" ? res() : json({}, 500)
  );

afterEach(() => {
  vi.unstubAllGlobals();
  added.length = 0;
});

describe("callAi", () => {
  it("reports an expired session", async () => {
    serve(() => json({ error: "signed-out" }, 401));
    expect(await ask()).toBe("signed-out");
    serve(() => new Response("<!DOCTYPE html>", { headers: { "content-type": "text/html" } }));
    expect(await ask()).toBe("signed-out");
    expect(aiErrorKey("signed-out")).toBe("aiSignedOut");
  });

  it("does not call a server error page a sign-out", async () => {
    serve(() => new Response("<html>", { status: 504, headers: { "content-type": "text/html" } }));
    expect(await ask()).toBe("failed");
  });

  it("says the quota is spent only when the server does", async () => {
    serve(() => json({ error: "provider-quota" }, 429));
    expect(await ask()).toBe("quota-exhausted");
    serve(() => json({ error: "something-else" }, 429));
    expect(await ask()).toBe("throttled");
  });

  it("says when Google refused the key, streamed or not", async () => {
    serve(() => ndjson([{ type: "error", status: 503, error: "key-rejected" }]));
    expect(await ask()).toBe("key-rejected");
    serve(() => json({ error: "key-rejected" }, 503));
    expect(await ask()).toBe("key-rejected");
    serve(() => ndjson([{ type: "error", status: 503, error: "provider-busy" }]));
    expect(await ask()).toBe("busy");
    expect(aiErrorKey("key-rejected")).toBe("aiKeyRejected");
  });

  it("returns aborted when the signal is cancelled mid-answer", async () => {
    const abort = new AbortController();
    serve(() => ndjson([{ type: "delta", text: "Part", provider: "gemini" }], true));
    expect(await ask({ signal: abort.signal, onDelta: () => abort.abort() })).toBe("aborted");
  });

  it("keeps the partial answer when the connection breaks", async () => {
    serve(() => ndjson([{ type: "delta", text: "Part", provider: "gemini" }], true));
    expect(await ask()).toEqual({ answer: "Part", provider: "gemini", costUsd: 0, incomplete: true });
    expect(added[0]?.provider).toBe("gemini");
  });

  it("keeps the partial answer when the stream ends without a result", async () => {
    serve(() => ndjson([{ type: "delta", text: "Part" }]));
    expect(await ask()).toMatchObject({ answer: "Part", incomplete: true });
  });

  it("passes on the server's incomplete flag", async () => {
    serve(() => ndjson([{ type: "done", answer: "All", provider: "claude", incomplete: true }]));
    expect(await ask()).toMatchObject({ answer: "All", incomplete: true });
    serve(() => ndjson([{ type: "done", answer: "All", provider: "claude", incomplete: false }]));
    expect(await ask()).not.toHaveProperty("incomplete");
  });
});

describe("usage summary", () => {
  const snapshot = (pacificDate: string) => ({
    claude: true,
    gemini: true,
    quota: {
      pacificDate,
      resetAt: 0,
      claude: null,
      gemini: { limit: 250, used: 250, remaining: 0, exhausted: true, throttledUntil: null },
    },
  });

  it("believes today's exhausted flag", async () => {
    vi.stubGlobal("fetch", async () => json(snapshot(ptDateStr())));
    await refreshQuota(true);
    expect((await getUsageSummary()).exhausted).toBe(true);
  });

  it("ignores an exhausted flag from an earlier Pacific day", async () => {
    vi.stubGlobal("fetch", async () => json(snapshot("2000-01-01")));
    await refreshQuota(true);
    const u = await getUsageSummary();
    expect(u.exhausted).toBe(false);
    expect(u.geminiRemaining).toBe(250);
  });
});

"use client";

// Single client-side gateway for all AI calls. There is NO artificial app
// limit — the meter tracks Google's REAL Gemini free-tier quota
// (gemini-3.6-flash: 20 requests/day, resetting at midnight US-Pacific),
// and Google's own 429 "quota exhausted" signal is surfaced directly.
//
// Google publishes no "calls remaining" endpoint, so the figure is reconciled
// from two sources: this device's durable IndexedDB log, and the server's
// count of the calls it proxied (which also folds in Google's real 429s and
// Anthropic's anthropic-ratelimit-* headers). Whichever has seen more calls
// wins, so the meter never flatters itself.
//
// The server figure is re-fetched on three triggers: landing on a screen that
// shows it, after every 10 AI calls, and once an hour.

import { db } from "./db";
import type { AnswerCheck } from "./answerCheck";
import { GEMINI_MODEL } from "./geminiApi";
import { getGeminiKey } from "./geminiKey";
import { ptDateStr, ptDayStartMs } from "./ptDay";
import type { Kundli } from "./astro/types";
import { buildKundliSummary } from "./kundliSummary";

/** Gemini Flash free tier: requests per day (Google-documented) */
export const GEMINI_FREE_RPD = 20;

/** Re-fetch the server's quota figures at least this often */
export const QUOTA_MAX_AGE_MS = 60 * 60 * 1000;
/** …and always after this many AI calls, whatever the clock says */
export const QUOTA_REFRESH_EVERY_CALLS = 10;

export interface AiConfig {
  geminiKey: string;
  /** server-side keys present? */
  serverClaude: boolean;
  serverGemini: boolean;
}

export interface AiCallResult {
  answer: string;
  provider: string;
  costUsd: number;
  /** the exact model that wrote it */
  model?: string;
  /** has another model compare the finished answer with the chart; null if it could not */
  verify?: () => Promise<AnswerCheck | null>;
  /** the answer was cut short (length limit, lost connection, provider stop) */
  incomplete?: boolean;
}

/** Anthropic's own remaining limits, read from its response headers */
export interface ClaudeLimits {
  requestsLimit: number | null;
  requestsRemaining: number | null;
  requestsResetAt: string | null;
  inputTokensRemaining: number | null;
  outputTokensRemaining: number | null;
  tokensResetAt: string | null;
  observedAt: number;
}

/** The server's view of the providers' quotas */
export interface RemoteQuota {
  fetchedAt: number;
  pacificDate: string;
  resetAt: number;
  gemini: {
    limit: number;
    used: number;
    remaining: number;
    exhausted: boolean;
    throttledUntil: number | null;
    limitConfirmed: boolean;
    observedAt: number | null;
  };
  claude: ClaudeLimits | null;
}

export async function getAiConfig(): Promise<AiConfig> {
  const key = await getGeminiKey();
  const remote = await refreshQuota();
  return {
    geminiKey: key,
    serverClaude: remote.serverClaude,
    serverGemini: remote.serverGemini,
  };
}

/** Is any AI provider reachable (server keys or a local Gemini key)? */
export function aiAvailable(cfg: AiConfig): boolean {
  return cfg.serverClaude || cfg.serverGemini || cfg.geminiKey.length > 0;
}

// ── Quota cache and its refresh policy ──────────────────────────────

interface QuotaCache {
  serverClaude: boolean;
  serverGemini: boolean;
  quota: RemoteQuota | null;
  /** when the server was last successfully reached (0 = never) */
  syncedAt: number;
  /** AI calls made since that sync — forces a re-fetch at 10 */
  callsSinceSync: number;
}

let cache: QuotaCache = {
  serverClaude: false,
  serverGemini: false,
  quota: null,
  syncedAt: 0,
  callsSinceSync: 0,
};

let inFlight: Promise<QuotaCache> | null = null;

type Listener = () => void;
const listeners = new Set<Listener>();

/** Notified whenever the quota figures change, so every meter stays in sync */
export function subscribeQuota(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify(): void {
  for (const fn of listeners) fn();
}

/** Has the cached figure aged out, run past 10 calls, or crossed into a new PT day? */
export function quotaIsStale(now = Date.now()): boolean {
  if (cache.syncedAt === 0) return true;
  if (cache.callsSinceSync >= QUOTA_REFRESH_EVERY_CALLS) return true;
  if (now - cache.syncedAt >= QUOTA_MAX_AGE_MS) return true;
  // A day boundary invalidates the count even if the sync is minutes old.
  return cache.quota !== null && cache.quota.pacificDate !== ptDateStr(now);
}

/** Adopt a snapshot that rode along on an AI call response — free freshness */
function adoptQuota(quota: RemoteQuota | undefined | null): void {
  if (!quota) return;
  cache = { ...cache, quota, syncedAt: Date.now(), callsSinceSync: 0 };
  notify();
}

/**
 * Fetch the server's quota figures. Skipped when the cache is still fresh
 * unless `force` is set; concurrent callers share one request.
 */
export async function refreshQuota(force = false): Promise<QuotaCache> {
  if (!force && !quotaIsStale()) return cache;
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      const res = await fetch("/api/ask-ai", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        cache = {
          serverClaude: Boolean(d.claude),
          serverGemini: Boolean(d.gemini),
          quota: (d.quota as RemoteQuota) ?? null,
          syncedAt: Date.now(),
          callsSinceSync: 0,
        };
        notify();
      }
    } catch {
      // offline — keep the last known figures and stay marked stale
    } finally {
      inFlight = null;
    }
    return cache;
  })();

  return inFlight;
}

export interface UsageSummary {
  /** Gemini calls made this Pacific day (Google's real quota window) */
  geminiCallsToday: number;
  /** Actual remaining free Gemini calls today */
  geminiRemaining: number;
  /** The enforced daily limit — Google's own number once a 429 confirmed it */
  geminiLimit: number;
  /** Google itself said the daily quota is gone */
  exhausted: boolean;
  /** A per-minute burst limit is in force until this time */
  throttledUntil: number | null;
  /** Next Pacific midnight, when the free quota resets */
  resetAt: number | null;
  /** When the server figures were last fetched (0 = never reached) */
  syncedAt: number;
  /** True when those figures are past their refresh triggers */
  stale: boolean;
  /** Anthropic's own reported remaining limits, if Claude has been used */
  claude: ClaudeLimits | null;
  costTodayUsd: number;
  cost30dUsd: number;
}

/**
 * The meter. Reconciles this device's durable call log with the server's
 * count; the higher of the two wins, and Google's own 429 overrides both.
 */
export async function getUsageSummary(): Promise<UsageSummary> {
  const ptStart = ptDayStartMs();
  const cutoff30 = Date.now() - 30 * 86400 * 1000;
  const ptRows = await db.aiUsage.where("createdAt").above(ptStart).toArray();
  const monthRows = await db.aiUsage.where("createdAt").above(cutoff30).toArray();
  // Backup models are logged under their own names: they do not draw on this
  const localGemini = ptRows.filter((r) => r.provider === "gemini").length;

  const remote = cache.quota;
  const limit = remote?.gemini.limit ?? GEMINI_FREE_RPD;
  // The server restarts and loses its count; this device only sees its own
  // calls. Trusting the larger figure keeps the meter honest either way.
  // A snapshot taken before Pacific midnight says nothing about today.
  const today = remote?.pacificDate === ptDateStr() ? remote.gemini : null;
  const used = Math.max(localGemini, today?.used ?? 0);
  const exhausted = today?.exhausted ?? false;

  return {
    geminiCallsToday: used,
    geminiRemaining: exhausted ? 0 : Math.max(0, limit - used),
    geminiLimit: limit,
    exhausted,
    throttledUntil: today?.throttledUntil ?? null,
    resetAt: remote?.resetAt ?? null,
    syncedAt: cache.syncedAt,
    stale: quotaIsStale(),
    claude: remote?.claude ?? null,
    costTodayUsd: ptRows.reduce((s, r) => s + r.costUsd, 0),
    cost30dUsd: monthRows.reduce((s, r) => s + r.costUsd, 0),
  };
}

export type AiCallError =
  | "quota-exhausted"
  | "throttled"
  | "unavailable"
  /** the provider is overloaded; trying again soon should work */
  | "busy"
  /** Google refused the Gemini key */
  | "key-rejected"
  | "failed"
  /** the session expired: the user must sign in again */
  | "signed-out"
  /** cancelled through opts.signal; show nothing */
  | "aborted";

/** Translation key explaining a failed AI call */
export function aiErrorKey(
  err: AiCallError
): "aiQuotaExhausted" | "aiThrottled" | "aiSignedOut" | "aiBusy" | "aiKeyRejected" | "aiUnavailable" {
  if (err === "signed-out") return "aiSignedOut";
  if (err === "busy") return "aiBusy";
  if (err === "key-rejected") return "aiKeyRejected";
  if (err === "quota-exhausted") return "aiQuotaExhausted";
  if (err === "throttled") return "aiThrottled";
  return "aiUnavailable";
}

export type AiMode = "standard" | "rashi" | "verify" | "schedule" | "match" | "dayplan";

export interface AiCallOptions {
  /** receives each chunk of the answer as it is written */
  onDelta?: (text: string) => void;
  /** abort to cancel the call and stop the provider */
  signal?: AbortSignal;
  /** earlier Q&A of this consultation, oldest first (last 4 are sent) */
  history?: { q: string; a: string }[];
  /** the second chart for "match" mode */
  partner?: Kundli;
  /** where the native lives now, named in the context */
  currentPlace?: string;
  /** read dashas and transits for this moment instead of now */
  atMs?: number;
}

type StreamMessage = { type: string; text?: string } & Record<string, unknown>;

/** Which failure a 429 is: only the server can say the day's quota is gone */
function limitError(data: Record<string, unknown> | null): AiCallError {
  adoptQuota(data?.quota as RemoteQuota | undefined);
  return data?.error === "provider-quota" ? "quota-exhausted" : "throttled";
}

/** Add one call to the durable log; a storage failure never loses an answer */
async function logUsage(provider: string, usage: unknown): Promise<number> {
  const u = (usage ?? {}) as { costUsd?: number; inputTokens?: number; outputTokens?: number };
  const costUsd = Number(u.costUsd ?? 0);
  try {
    await db.aiUsage.add({
      date: ptDateStr(),
      provider,
      inputTokens: Number(u.inputTokens ?? 0),
      outputTokens: Number(u.outputTokens ?? 0),
      costUsd,
      createdAt: Date.now(),
    });
  } catch {
    // the meter is best-effort
  }
  return costUsd;
}

const CHECK_RETRY_MS = 15_000;

async function checkAnswer(body: Record<string, unknown>, cfg: AiConfig): Promise<AnswerCheck | null> {
  try {
    const res = await fetch("/api/check-ai", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(cfg.geminiKey ? { "x-gemini-key": cfg.geminiKey } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!res.ok || res.redirected) return null;
    const check = (await res.json()) as AnswerCheck;
    return Array.isArray(check?.errors) ? check : null;
  } catch {
    return null;
  }
}

/** What lies behind a 503 */
function unavailableError(code: unknown): AiCallError {
  return code === "key-rejected" ? "key-rejected" : code === "provider-busy" ? "busy" : "unavailable";
}

/** Make one AI call; usage recorded for the real-quota meter. */
export async function callAi(
  question: string,
  kundli: Kundli,
  lang: "en" | "hi",
  cfg: AiConfig,
  /** "rashi" = personal life-area reading; "verify" = test a pasted forecast */
  mode: AiMode = "standard",
  opts: AiCallOptions = {}
): Promise<AiCallResult | AiCallError> {
  let answer = "";
  let provider = "unknown";
  let final: StreamMessage | null = null;
  let charts: Record<string, unknown> = {};
  try {
    if (opts.signal?.aborted) return "aborted";
    const headers: Record<string, string> = {
      "content-type": "application/json",
    };
    if (cfg.geminiKey) headers["x-gemini-key"] = cfg.geminiKey;

    charts = {
      kundli: buildKundliSummary(kundli, opts.currentPlace, opts.atMs),
      ...(opts.partner ? { partner: buildKundliSummary(opts.partner) } : {}),
    };
    const res = await fetch("/api/ask-ai", {
      method: "POST",
      headers,
      signal: opts.signal,
      body: JSON.stringify({
        question,
        lang,
        mode,
        ...charts,
        ...(opts.history?.length
          ? { history: opts.history.slice(-4).map((h) => ({ q: h.q.slice(0, 4000), a: h.a.slice(0, 8000) })) }
          : {}),
        stream: true,
      }),
    });
    cache.callsSinceSync += 1;

    // An expired session answers 401, or (through a redirect) with a web page
    const isPage = res.headers.get("content-type")?.includes("text/html") ?? false;
    if (res.status === 401 || res.redirected || (res.ok && isPage)) return "signed-out";

    if (!res.ok || !res.body) {
      if (res.status === 429) return limitError(await res.json().catch(() => null));
      void refreshQuota();
      if (res.status !== 503) return "failed";
      return unavailableError((await res.json().catch(() => null))?.error);
    }

    // NDJSON stream: {"type":"delta","text"} … then {"type":"done"|"error"}
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        if (!line.trim()) continue;
        const msg = JSON.parse(line) as StreamMessage;
        if (msg.type === "delta" && msg.text) {
          answer += msg.text;
          if (typeof msg.provider === "string") provider = msg.provider;
          opts.onDelta?.(msg.text);
        } else {
          final = msg;
        }
      }
    }
  } catch {
    if (opts.signal?.aborted) return "aborted";
    cache.callsSinceSync += 1;
    notify();
    if (!answer) return "failed";
  }
  if (opts.signal?.aborted) return "aborted";

  if (final?.type !== "done") {
    void refreshQuota();
    // Cut off part-way: what was written is still worth reading
    if (answer) {
      await logUsage(provider, undefined);
      notify();
      return { answer, provider, costUsd: 0, incomplete: true };
    }
    const status = Number(final?.status ?? 502);
    if (status === 429) return limitError(final);
    return status === 503 ? unavailableError(final?.error) : "failed";
  }

  provider = String(final.provider ?? provider);
  const usedModel = typeof final.model === "string" ? final.model : "";
  const isBackup = provider === "gemini" && usedModel !== "" && usedModel !== GEMINI_MODEL;
  const costUsd = await logUsage(isBackup ? usedModel : provider, final.usage);
  // Every answer carries the server's fresh figures; the 10-call and hourly
  // triggers only have to cover calls that failed to return one.
  adoptQuota(final.quota as RemoteQuota | undefined);
  void refreshQuota();
  notify();
  const text = String(final.answer ?? answer);
  const model = usedModel || undefined;
  return {
    answer: text,
    provider,
    costUsd,
    model,
    ...(final.incomplete
      ? { incomplete: true }
      : {
          verify: async () => {
            const body = { question, answer: text, lang, model, ...charts };
            const check = await checkAnswer(body, cfg);
            if (check) return check;
            // Overloads usually pass within seconds: one more try, unhurried
            await new Promise((r) => setTimeout(r, CHECK_RETRY_MS));
            return checkAnswer(body, cfg);
          },
        }),
  };
}

export function fmtCost(usd: number): string {
  if (usd === 0) return "$0.00";
  if (usd < 0.01) return `<$0.01`;
  return `$${usd.toFixed(2)}`;
}

/** "3h 12m" — a coarse duration label for quota reset / last-sync lines */
export function fmtDuration(ms: number): string {
  const mins = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/** How long until the free quota resets */
export function fmtUntil(target: number, now = Date.now()): string {
  return fmtDuration(target - now);
}

// Server-side facts about the Gemini API shared by the AI and key-check routes.

export const GEMINI_API = "https://generativelanguage.googleapis.com/v1beta/models";
export const GEMINI_MODEL = "gemini-3.6-flash";

export interface Attempt {
  model: string;
  /** how long to wait for it to start answering */
  waitMs: number;
}

/**
 * Google's free models are often overloaded (503) or silent for a while, but
 * rarely all at once: move down the list, then give the first another chance.
 */
export const GEMINI_ATTEMPTS: Attempt[] = [
  { model: GEMINI_MODEL, waitMs: 40_000 },
  { model: "gemini-3.5-flash", waitMs: 30_000 },
  { model: "gemini-3.5-flash-lite", waitMs: 20_000 },
  { model: GEMINI_MODEL, waitMs: 20_000 },
];

/**
 * The first response that is not "overloaded" or a missing model. Null when
 * every attempt failed, the caller went away, or the deadline passed.
 */
export async function firstResponding(
  attempts: Attempt[],
  client: AbortSignal,
  deadline: number,
  send: (model: string, signal: AbortSignal) => Promise<Response>
): Promise<Response | null> {
  for (const { model, waitMs } of attempts) {
    const left = deadline - Date.now();
    if (client.aborted || left <= 0) return null;
    // Limits only the wait for a first response, not the answer that follows
    const silent = new AbortController();
    const timer = setTimeout(() => silent.abort(), Math.min(waitMs, left));
    try {
      const res = await send(model, AbortSignal.any([client, silent.signal, AbortSignal.timeout(left)]));
      if (res.status < 500 && res.status !== 404) return res;
      console.error(`Gemini ${model}: ${res.status}`);
      await res.body?.cancel().catch(() => {});
    } catch {
      if (client.aborted) return null;
      console.error(`Gemini ${model}: no response`);
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

/** Accepts both classic "AIza…" keys and the newer "AQ."-prefixed format */
export const looksLikeKey = (key: string): boolean => /^[A-Za-z0-9._-]{20,200}$/.test(key);

/** Did Google refuse the key itself, rather than this one request? */
export function isKeyRefusal(status: number, body: string): boolean {
  if (status === 401 || status === 403) return true;
  return status === 400 && /API_KEY_INVALID|API key (not valid|expired)/i.test(body);
}

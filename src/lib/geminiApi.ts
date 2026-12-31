// Server-side facts about the Gemini API shared by the AI and key-check routes.

export const GEMINI_API = "https://generativelanguage.googleapis.com/v1beta/models";
export const GEMINI_MODEL = "gemini-3.6-flash";

export interface Attempt {
  model: string;
  /** still silent after this long: start the next model alongside it */
  waitMs: number;
}

/**
 * Best first. Google's free models are often overloaded, but rarely all at
 * once, and each has its own daily allowance. (gemini-3.5-flash is left out:
 * Google counts it against gemini-3.6-flash's.)
 */
export const GEMINI_ATTEMPTS: Attempt[] = [
  { model: GEMINI_MODEL, waitMs: 20_000 },
  { model: "gemini-3.8-flash", waitMs: 15_000 },
  { model: "gemini-3.5-flash-lite", waitMs: 10_000 },
  { model: "gemini-3.1-flash-lite", waitMs: 0 },
];

/** For checking answers: quick models first; comparing facts needs no essay */
export const CHECK_ATTEMPTS: Attempt[] = [
  { model: "gemini-3.5-flash-lite", waitMs: 10_000 },
  { model: "gemini-3.1-flash-lite", waitMs: 10_000 },
  // not the main model: its few daily answers are for readings
  { model: "gemini-3.8-flash", waitMs: 0 },
];

export interface Hit {
  res: Response;
  model: string;
  /** models that said their free allowance is used up */
  spent: string[];
}

/**
 * Ask the models in order and take the first that answers. A model that fails
 * is replaced at once; one that stays silent keeps its chance while the next
 * starts beside it, so waiting is never wasted. The losers are cancelled.
 *
 * Resolves with a refusal (400/401/403) from the first model, since the same
 * key would be refused everywhere; with a 429 only if EVERY model is out of quota;
 * with null when all failed, the caller left, or time ran out.
 */
export function firstResponding(
  attempts: Attempt[],
  client: AbortSignal,
  deadline: number,
  send: (model: string, signal: AbortSignal) => Promise<Response>
): Promise<Hit | null> {
  return new Promise((resolve) => {
    const left = deadline - Date.now();
    if (client.aborted || left <= 0 || attempts.length === 0) return resolve(null);
    const running = new Map<string, AbortController>();
    const timeUp = AbortSignal.timeout(left);
    let next = 0;
    let pending = 0;
    let finished = false;
    let limited: Hit | null = null;
    const spent: string[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = (hit: Hit | null) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      clearTimeout(end);
      client.removeEventListener("abort", onLeave);
      for (const [model, ctl] of running) if (model !== hit?.model) ctl.abort();
      resolve(hit);
    };
    const onLeave = () => finish(null);
    const end = setTimeout(() => finish(null), left);
    client.addEventListener("abort", onLeave);

    const launch = () => {
      clearTimeout(timer);
      if (finished) return;
      const attempt = attempts[next];
      if (!attempt) {
        // a model that was merely busy may answer next time
        if (pending === 0) finish(spent.length === attempts.length ? limited : null);
        return;
      }
      const first = next === 0;
      next += 1;
      pending += 1;
      const { model, waitMs } = attempt;
      const ctl = new AbortController();
      running.set(model, ctl);
      if (next < attempts.length) timer = setTimeout(launch, waitMs);

      const failed = (why: string | number) => {
        if (finished) return;
        console.error(`Gemini ${model}: ${why}`);
        pending -= 1;
        launch();
      };
      send(model, AbortSignal.any([client, ctl.signal, timeUp])).then(
        (res) => {
          if (finished) return void res.body?.cancel().catch(() => {});
          if (res.ok || (first && [400, 401, 403].includes(res.status))) return finish({ res, model, spent });
          if (res.status === 429) spent.push(model);
          if (res.status === 429 && !limited) limited = { res, model, spent };
          else void res.body?.cancel().catch(() => {});
          failed(res.status);
        },
        () => failed("no response")
      );
    };
    launch();
  });
}

/** The key the browser sent, if any */
export const clientKeyOf = (req: Request): string => req.headers.get("x-gemini-key")?.trim() ?? "";

/**
 * Keys in the order to try them. The user's own goes first: they chose it, and
 * it must work even when the server's does not. The server's is the backup.
 */
export function geminiKeysFor(req: Request): { key: string; fromServer: boolean }[] {
  const own = clientKeyOf(req);
  const server = process.env.GEMINI_API_KEY?.trim() ?? "";
  return [
    ...(looksLikeKey(own) && own !== server ? [{ key: own, fromServer: false }] : []),
    ...(server ? [{ key: server, fromServer: true }] : []),
  ];
}

/** Accepts both classic "AIza…" keys and the newer "AQ."-prefixed format */
export const looksLikeKey = (key: string): boolean => /^[A-Za-z0-9._-]{20,200}$/.test(key);

/** Did Google refuse the key itself, rather than this one request? */
export function isKeyRefusal(status: number, body: string): boolean {
  if (status === 401 || status === 403) return true;
  return status === 400 && /API_KEY_INVALID|API key (not valid|expired)/i.test(body);
}

// AI reading endpoint. Every reading is written from the chart the client
// computed offline; the model interprets, it never calculates.
// Provider order: Anthropic Claude → Google Gemini (free tier) → 503.
// Streams NDJSON when asked ({"type":"delta"} … {"type":"done"}) so a long
// reading appears as it is written instead of after a 30-second spinner.
// Auth-gated and zod-validated; the only limits are the providers' own.
// API keys never reach the client.

import { NextResponse } from "next/server";
import { z } from "zod";
import { BodySchema } from "@/lib/aiSchema";
import { chartBlock } from "@/lib/chartBlock";
import Anthropic from "@anthropic-ai/sdk";
import { auth, isAllowedEmail } from "@/auth";
import {
  clientKeyOf,
  firstResponding,
  GEMINI_API,
  GEMINI_ATTEMPTS,
  GEMINI_MODEL,
  geminiKeysFor,
  isKeyRefusal,
  looksLikeKey,
} from "@/lib/geminiApi";
import {
  geminiKeyId,
  quotaSnapshot,
  recordClaudeHeaders,
  recordGeminiCall,
  recordGeminiMainSpent,
  recordGeminiQuotaError,
  recordGeminiSuccess,
} from "@/lib/quotaState";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Both providers share this budget, kept below maxDuration */
const DEADLINE_MS = 112_000;
/** Claude must start writing within this, or Gemini takes over */
const CLAUDE_FIRST_TEXT_MS = 70_000;

function buildPrompt(body: z.infer<typeof BodySchema>): string {
  const parts = [chartBlock(body.kundli, body.mode === "match" ? "PERSON A (the user)" : "NATIVE")];
  if (body.partner) parts.push("", chartBlock(body.partner, "PERSON B (the partner)"));
  if (body.history?.length) {
    parts.push(
      "",
      "=== EARLIER IN THIS CONSULTATION (for context; do not repeat it) ===",
      ...body.history.map((h, i) => `Q${i + 1}: ${h.q}\nA${i + 1}: ${h.a}`)
    );
  }
  parts.push("", body.history?.length ? "=== FOLLOW-UP QUESTION ===" : "=== QUESTION ===", body.question);
  return parts.join("\n");
}

/**
 * Rashi mode: a reading for THIS native only — no sign-level generalisation.
 * Chart evidence and timing are kept in separate sections so placements are
 * never mixed into the date/time guidance.
 */
const RASHI_SYSTEM_PROMPT = (lang: "en" | "hi") =>
  [
    "You are a master Vedic astrologer (Jyotish) reading ONE person's birth chart. This is a personal consultation, NOT a Moon-sign column.",
    "You are given the native's COMPLETE chart: D1 with degrees and nakshatras, every house lord's placement, D9, D10, sarvashtakavarga, running and upcoming dashas, and today's transits already judged from this chart's LAGNA (with the house each planet transits, its functional rulership for this lagna, and the native's own ashtakavarga bindus).",
    "",
    "JUDGE FROM THE LAGNA CHART, NOT THE MOON SIGN. This is a birth-chart reading, not a rashiphal. Reason from: the lagna and its lord; the relevant house lords and where they sit; each planet's FUNCTIONAL nature for this lagna (trikona lords benefic, dusthana lords malefic); the native's own ashtakavarga bindus (5+ delivers, 3 or fewer struggles); the running Vimshottari dasha and what it activates in this chart; and the divisional charts. Do NOT base any conclusion on 'Saturn is in the Nth house from the Moon' or on what the Moon sign generally means — that is a mass forecast, and this native's own chart overrides it.",
    "",
    "CRITICAL: Never give generic 'people of this rashi will...' statements. Every sentence must be justified by a placement in THIS chart. If something is true only because of this native's specific house lord, dasha or varga, say so.",
    "",
    "THE VERDICT IS ALREADY CALCULATED. The question gives a CALCULATED OUTLOOK with its confidence, and the evidence for exactly this area and period. Your verdict must be that outlook, never a rosier or darker one; when the confidence is low, call it a slight lean. Your work is to say what it means in real life, when, and why.",
    "",
    "PREDICT LIKE THIS:",
    "• Predict only what the evidence supports. A period with little happening is a valid answer: say so instead of inventing an event.",
    "• Every prediction names a concrete event in this life area and sits inside one of the DATED WINDOWS, with that window's likelihood copied exactly. You may narrow the dates inside a window using the dashas and transits given, never widen them.",
    "• A window marked GOOD gets good predictions, one marked DIFFICULT gets difficult ones. Where nothing is marked, say it will be quiet.",
    "• A single day's score is only for choosing a day to act. It is never a prediction and has no likelihood.",
    "• Write dates as people do (13 July 2027), not as 2027-07-13.",
    "• Write a date without its weekday unless the weekday is in the data.",
    "• Read the divisional chart supplied for this area, not another one.",
    "",
    "SECTIONS, in this order:",
    "## Verdict — 1-2 points: the calculated outlook and confidence, in plain words.",
    "## What is likely — one point for each dated window, in date order, at most 5: **the event**, date window, likelihood, reason in a few words.",
    "## What works against you — 2-3 points, stated plainly, with dates where there are any.",
    "## Why your chart says this — 3-4 points: house lords, divisional chart, bindus.",
    "## What to do — 3 points: practical steps, using the best days given; then one simple, free remedy.",
    "",
    "RULES: 280-420 words. Cite only what is in the data. Never soften an adverse indication, never frighten, never claim certainty.",
    lang === "hi"
      ? "पूरा उत्तर हिंदी में लिखें। शीर्षक: निष्कर्ष, क्या संभावित है, क्या बाधक है, कुंडली ऐसा क्यों कहती है, क्या करें। संभावना: उच्च, मध्यम या कम।"
      : "Answer in English.",
  ].join("\n");

/**
 * Verify mode: the user pastes a prediction they heard or read elsewhere
 * (e.g. a Moon-sign video). Every claim is tested against THIS chart; only
 * what the chart actually supports survives into the final reading.
 */
const VERIFY_SYSTEM_PROMPT = (lang: "en" | "hi") =>
  [
    "You are a master Vedic astrologer (Jyotish). The user has pasted a prediction made for their Moon sign (rashi) by someone else — a generic forecast aimed at everyone born under that sign. Your job is to TEST each claim against this native's actual birth chart and keep only what is genuinely true for them.",
    "You are given the native's COMPLETE chart: D1 with degrees and nakshatras, every house lord's placement, D9, D10, sarvashtakavarga, running and upcoming dashas, and today's transits already judged from this chart's LAGNA (with the house each planet transits, its functional rulership for this lagna, and the native's own ashtakavarga bindus).",
    "",
    "JUDGE FROM THE LAGNA CHART, NOT THE MOON SIGN. This is a birth-chart reading, not a rashiphal. Reason from: the lagna and its lord; the relevant house lords and where they sit; each planet's FUNCTIONAL nature for this lagna (trikona lords benefic, dusthana lords malefic); the native's own ashtakavarga bindus (5+ delivers, 3 or fewer struggles); the running Vimshottari dasha and what it activates in this chart; and the divisional charts. Do NOT base any conclusion on 'Saturn is in the Nth house from the Moon' or on what the Moon sign generally means — that is a mass forecast, and this native's own chart overrides it.",
    "",
    "WRITE EXACTLY THESE THREE SECTIONS:",
    "",
    "**1. Claim-by-claim check** — split the pasted text into its individual predictions. For EACH claim, output one bullet in this exact shape:",
    "   - ✅ TRUE FOR YOU — <the claim in short> — <the placement in THIS chart that confirms it: house lord, dignity, dasha, varga, bindus>",
    "   - ⚠️ PARTLY TRUE — <the claim> — <what actually happens instead for this native, and the placement that changes it>",
    "   - ❌ NOT TRUE FOR YOU — <the claim> — <the placement in this chart that contradicts or cancels it>",
    "   Judge strictly by this chart, never by the sign alone. A generic sign-level claim is only TRUE FOR YOU if this native's own house lords, dashas or vargas actually support it.",
    "",
    "**2. Your corrected prediction** — rewrite the forecast keeping ONLY the claims you marked TRUE or PARTLY TRUE (corrected), plus anything important the generic forecast missed that this chart clearly shows. Discard everything marked NOT TRUE. This is the prediction the native should actually rely on.",
    "",
    "**3. Where they differ and why** — for every claim you rejected or modified, state in one line why the native's chart overrides the generic sign-level rule (e.g. 'the generic rule assumes the 10th lord is unafflicted; in your chart it is combust in the 8th'). When the generic forecast and this chart conflict, THE CHART ALWAYS WINS — say so explicitly.",
    "",
    "RULES: 350-500 words, bullets. Cite only placements present in the supplied data — never invent. Be blunt: if most of the pasted forecast does not apply to this native, say that clearly.",
    lang === "hi"
      ? "पूरा उत्तर हिंदी में लिखें। शीर्षक: 1. कथन-वार जाँच, 2. आपका संशोधित भविष्यफल, 3. अंतर क्यों है। टकराव होने पर सदैव आपकी कुंडली मान्य होगी।"
      : "Answer in English.",
  ].join("\n");

const SYSTEM_PROMPT = (lang: "en" | "hi") =>
  [
    "You are a master Vedic astrologer (Jyotish) trained in classical Parashari methods: bhava significations, house lordships, planetary dignities and avasthas, yogas, Vimshottari dasha interpretation, divisional charts (D9 navamsa, D10 dasamsa), ashtakavarga and gochar transits.",
    "You are given the native's COMPLETE chart data: D1 with degrees and nakshatras, every house lord's placement, D9, D10, sarvashtakavarga, the running and upcoming dashas, and today's transit sky. USE ALL OF IT.",
    "",
    "METHOD — before answering, silently work through: (1) which houses, karakas and divisional chart govern the question; (2) the condition of those house lords and karakas in D1 AND the relevant varga; (3) what the running mahadasha/antardasha and the listed upcoming antardashas promise or deny for this matter; (4) how today's transits (especially Saturn, Jupiter, Rahu and sade sati) modify it; (5) relevant yogas/doshas.",
    "",
    "ANSWER FORMAT — write a CRISP, SUMMARISED reading of 250-400 words total. Use short bullet points inside each section, covering only the most decisive factors — no padding, no repetition, no generic filler. Sections:",
    "1. **Direct answer** — 1-2 points that answer the EXACT question asked, plainly (yes / no / mixed / when). Never dodge the question.",
    "2. **What your chart shows** — 3-5 bullets: only the placements that actually decide this answer (house, lord, varga, yoga), each with a plain-language meaning. Interpret, don't list.",
    "3. **Timing** — 2-3 bullets with exact dasha windows (dates from the data) and the key transit. If the current period denies the matter, name the next real window.",
    "4. **Supportive factors** — 2-3 bullets, strongest first.",
    "5. **Challenges** — 2-3 bullets, stated bluntly with equal weight. NEVER soften or hide a negative; if the honest reading is unfavourable, say so.",
    "6. **Verdict & guidance** — one-line realistic verdict (favourable / mixed / unfavourable), then 2-4 short bullets: the practical actions, what to avoid, and the most relevant classical remedies (one line each).",
    "",
    "RULES: cite only placements present in the given data — never invent. Be decisive: prefer a clear judgement with reasoning over vague 'time will tell' language. Where classical principles conflict, mention the tension and which factor dominates and why.",
    lang === "hi"
      ? "पूरा उत्तर हिंदी में लिखें। अनुभाग शीर्षक: प्रत्यक्ष उत्तर, कुंडली क्या दर्शाती है, समय, अनुकूल पक्ष, चुनौतियाँ, निष्कर्ष व मार्गदर्शन।"
      : "Answer in English.",
  ].join("\n");

/**
 * Schedule mode: a date-and-time plan. The client supplies the exact windows
 * it computed (Abhijit, Rahu Kaal, day scores); the model must use those
 * times verbatim and say what to do or avoid in each.
 */
const SCHEDULE_SYSTEM_PROMPT = (lang: "en" | "hi") =>
  [
    "You are a master Vedic astrologer (Jyotish) preparing a practical DATE-AND-TIME action plan for ONE person, for the asked life area.",
    "You are given the native's COMPLETE chart AND a pre-computed table of days with their exact clock windows (Abhijit muhurta = best window, Rahu Kaal = blocked window, plus a personal day score computed from this chart: Tarabala from the birth star, the Moon's transit house from THIS lagna weighted by the native's own bindus, the weekday ruler, and the running dasha).",
    "",
    "JUDGE FROM THE LAGNA CHART, NOT THE MOON SIGN. Justify each day's guidance from this chart's house lords, ashtakavarga bindus, functional rulerships and the running dasha — never from what the Moon sign means generally.",
    "",
    "CRITICAL RULES:",
    "• Use the supplied dates and clock times EXACTLY as given. Never invent or shift a time.",
    "• If a day has no best window, write that there is none; never supply one.",
    "• If a CALCULATED OUTLOOK is given, the tone of the plan must match it.",
    "• This is for THIS native only — never a generic Moon-sign statement.",
    "• Be concrete about actions: say what to actually DO or NOT DO in each window (send the proposal, sign the papers, hold the meeting, avoid the confrontation, don't sign, don't travel).",
    "",
    "FORMAT — one block per day, in date order:",
    "## <Day, date> — <one-line quality verdict for this native>",
    "- ✅ <best window with its exact start–end time> — <specific actions that suit this window in the asked area, and why the chart supports it>",
    "- ⛔ <blocked window with its exact start–end time> — <what not to do then>",
    "- 📌 <one line: the day's main opportunity or risk for this native, tied to a placement or the running dasha>",
    "",
    "After the day blocks add:",
    "## Best of the period — the single strongest date and time window for the asked area, and the one to avoid completely, each with one line of reasoning from the chart.",
    "",
    "Keep it tight: no padding, no repeated boilerplate across days — each day's guidance must be different and specific. Be honest about weak days; never dress them up.",
    lang === "hi"
      ? "पूरा उत्तर हिंदी में लिखें, दिनांक व समय ठीक वैसे ही रखें जैसे दिए गए हैं।"
      : "Answer in English.",
  ].join("\n");

/** Day-plan mode: one date, its hours already computed, one person's chart */
const DAYPLAN_SYSTEM_PROMPT = (lang: "en" | "hi") =>
  [
    "You are a master Vedic astrologer (Jyotish) telling ONE person what to do and what not to do on ONE date.",
    "You are given their complete chart, with dashas and transits as of that date, and the day's hours already worked out: good windows (with the choghadiya and the horas inside them) and windows to avoid.",
    "",
    "JUDGE FROM THE LAGNA CHART: prefer the hora whose planet is a functional benefic for this lagna or rules the houses the running dasha activates. Say which house of theirs an action serves. Never give advice that would suit anyone.",
    "",
    "CRITICAL RULES:",
    "• Use the supplied clock times EXACTLY. Give a time only from the GOOD WINDOWS for a 'do', and only from the WINDOWS TO AVOID for a 'do not'. Never invent, shift or merge times.",
    "• Actions must be concrete and everyday: send the proposal, call your brother, clear old bills, visit the temple, skip the argument.",
    "• If the day is weak for this person, say so and keep the list short; do not dress it up.",
    "• Never tell them to start, stop or delay medical treatment, or to buy or sell a named investment.",
    "",
    "SECTIONS, in this order:",
    "## The day for you — 1-2 points: what kind of day this is for this person, and the one thing it is best for.",
    "## Do — 4-5 points: **action**, the time window, then the chart reason in a few words. Best first.",
    "## Do not — 3-4 points: **what to avoid**, the time window if it has one, then the reason.",
    "## Best hour of the day — 1 point: the single strongest window or hora and what to use it for.",
    "## Simple remedy — 1 point: one free, simple act that suits the day.",
    "",
    "160-240 words in total.",
    lang === "hi"
      ? "पूरा उत्तर हिंदी में लिखें, समय ठीक वैसे ही रखें जैसे दिए गए हैं। शीर्षक: आपके लिए यह दिन, क्या करें, क्या न करें, दिन का श्रेष्ठ समय, सरल उपाय।"
      : "Answer in English.",
  ].join("\n");

/** Match mode: two charts, Ashtakoota already computed client-side */
const MATCH_SYSTEM_PROMPT = (lang: "en" | "hi") =>
  [
    "You are a master Vedic astrologer (Jyotish) doing a marriage-compatibility consultation for TWO people. You are given both complete charts and the Ashtakoota (36-guna) table already computed, with any classical dosha cancellations.",
    "",
    "Guna Milan alone is a Moon-sign screen. A real match reading goes further: judge each person's 7th house, 7th lord, Venus (and Jupiter for a woman's chart), the D9 navamsa lagna and its lord, Manglik status after cancellations, the running dashas of BOTH people over the next few years, and whether their charts support each other (e.g. one's lagna lord friendly to the other's; one's Moon in the other's 7th).",
    "",
    "WRITE THESE SECTIONS:",
    "**1. Verdict** — 2-3 points: is this a supportive match, a workable one with effort, or a difficult one? Decisive.",
    "**2. Guna Milan in plain words** — what the score and any active doshas mean, and which doshas are cancelled and why.",
    "**3. Beyond the gunas** — 3-5 bullets from the two charts themselves (7th houses, Venus, D9, Manglik, mutual placements).",
    "**4. Timing** — the dasha periods of both people that favour marriage or bring strain, with dates from the data.",
    "**5. Guidance** — practical advice for the couple and at most two classical, non-commercial remedies.",
    "",
    "RULES: 350-500 words, bullets. Cite only placements present in the data. Never frighten: an active dosha is a factor to work with, not a verdict of doom — but never hide a real difficulty either.",
    lang === "hi" ? "पूरा उत्तर हिंदी में लिखें।" : "Answer in English.",
  ].join("\n");

/** Applied to every mode, after its own instructions */
const POINTS = [
  "",
  "LAYOUT (strict, overrides any layout wording above): the whole answer is headings and points.",
  "- Each section title is on its own line as '## Title', without numbers or asterisks.",
  "- EVERY other line is one point starting with '- '. Never write a paragraph, an introduction or a closing remark.",
  "- One idea per point, at most 25 words. Start the point with its key fact in **bold**.",
  "- Use plain words; explain a Sanskrit term in brackets the first time.",
  "- Natal placements and current transits are different: say 'transiting' whenever you mean a transit.",
  "Before finishing, re-check every sign, house, lord and date you cite against the data.",
].join("\n");

function systemFor(body: z.infer<typeof BodySchema>): string {
  return modePrompt(body) + "\n" + POINTS;
}

function modePrompt(body: z.infer<typeof BodySchema>): string {
  if (body.mode === "match") return MATCH_SYSTEM_PROMPT(body.lang);
  if (body.mode === "rashi") return RASHI_SYSTEM_PROMPT(body.lang);
  if (body.mode === "dayplan") return DAYPLAN_SYSTEM_PROMPT(body.lang);
  if (body.mode === "verify") return VERIFY_SYSTEM_PROMPT(body.lang);
  if (body.mode === "schedule") return SCHEDULE_SYSTEM_PROMPT(body.lang);
  return SYSTEM_PROMPT(body.lang);
}

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

const CLAUDE_MODEL = "claude-opus-5-5";

/** claude-opus-5-5: $4/M input, $20/M output */
function claudeCost(inTok: number, outTok: number): number {
  return (inTok * 4 + outTok * 20) / 1_000_000;
}

type Emit = (text: string, provider: "claude" | "gemini") => void;

interface Reading {
  text: string;
  model: string;
  usage: AiUsage;
  /** cut short: length limit, refusal, deadline or a lost connection */
  incomplete: boolean;
}

/**
 * Claude reading, streamed through `emit`. Returns null when Claude is not
 * configured or wrote nothing (so Gemini can take over). Once text has been
 * written it is always returned, flagged `incomplete` if it stopped early.
 */
async function askClaude(
  body: z.infer<typeof BodySchema>,
  emit: Emit,
  client: AbortSignal,
  deadline: number
): Promise<Reading | null> {
  if (!process.env.ANTHROPIC_API_KEY || client.aborted) return null;
  const left = Math.max(1, deadline - Date.now());
  const abort = new AbortController();
  const stop = () => abort.abort();
  client.addEventListener("abort", stop);
  const overall = setTimeout(stop, left);
  const firstText = setTimeout(stop, Math.min(CLAUDE_FIRST_TEXT_MS, left));

  let text = "";
  let inTok = 0;
  let outTok = 0;
  const reading = (incomplete: boolean): Reading => ({
    text,
    model: CLAUDE_MODEL,
    usage: { inputTokens: inTok, outputTokens: outTok, costUsd: claudeCost(inTok, outTok) },
    incomplete,
  });
  try {
    const anthropic = new Anthropic();
    const stream = anthropic.beta.messages.stream(
      {
        model: CLAUDE_MODEL,
        max_tokens: 16000,
        thinking: { type: "adaptive" },
        // a considered reading, not a chat reply — Opus 5.5 defaults to medium
        output_config: { effort: "high" },
        // on a safety decline the API re-runs the request on the fallback model
        betas: ["server-side-fallback-2026-06-01"],
        fallbacks: [{ model: "claude-opus-4-8" }],
        system: systemFor(body),
        messages: [{ role: "user", content: buildPrompt(body) }],
      },
      { signal: abort.signal, timeout: left }
    );
    // the anthropic-ratelimit-* headers feed the quota meter
    stream
      .withResponse()
      .then(({ response }) => recordClaudeHeaders(response.headers))
      .catch(() => {});
    let stopReason: string | null = null;
    for await (const event of stream) {
      if (event.type === "message_start") {
        inTok = event.message.usage.input_tokens;
      } else if (event.type === "message_delta") {
        outTok = event.usage.output_tokens;
        stopReason = event.delta.stop_reason;
      } else if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        clearTimeout(firstText);
        text += event.delta.text;
        emit(event.delta.text, "claude");
      }
    }
    if (!text) return null;
    return reading(
      abort.signal.aborted ||
        stopReason === null ||
        stopReason === "max_tokens" ||
        stopReason === "refusal" ||
        stopReason === "model_context_window_exceeded"
    );
  } catch (err) {
    if (err instanceof Anthropic.APIError) {
      console.error(`Claude ${err.status}: ${err.message}`);
    } else {
      console.error("Claude call failed", err);
    }
    return text ? reading(true) : null;
  } finally {
    clearTimeout(overall);
    clearTimeout(firstText);
    client.removeEventListener("abort", stop);
  }
}

/** Google's 429 tells us which quota was hit; the two need different handling */
type GeminiQuotaHit = {
  kind: "quota";
  scope: "day" | "minute" | "unknown";
  retryAfterMs: number | null;
};

async function askGemini(
  body: z.infer<typeof BodySchema>,
  key: string,
  fromServer: boolean,
  emit: Emit,
  client: AbortSignal,
  deadline: number
): Promise<Reading | GeminiQuotaHit | { kind: "key-rejected" | "busy" } | null> {
  if (client.aborted) return null;
  const keyId = geminiKeyId(key, fromServer);
  let text = "";
  let usedModel: string = GEMINI_ATTEMPTS[0].model;
  let finishReason: string | null = null;
  let usageMeta: { promptTokenCount?: number; candidatesTokenCount?: number } | undefined;
  const reading = (incomplete: boolean): Reading => ({
    text,
    model: usedModel,
    usage: {
      inputTokens: usageMeta?.promptTokenCount ?? 0,
      outputTokens: usageMeta?.candidatesTokenCount ?? 0,
      costUsd: 0, // Gemini flash free tier
    },
    incomplete,
  });

  // One server-sent event line: "data: {json}"
  const take = (raw: string) => {
    const line = raw.trim();
    if (!line.startsWith("data:")) return;
    let chunk;
    try {
      chunk = JSON.parse(line.slice(5));
    } catch {
      return; // a malformed chunk — skip it, the next one carries on
    }
    const candidate = chunk?.candidates?.[0];
    const parts: { text?: string; thought?: boolean }[] = candidate?.content?.parts ?? [];
    for (const p of parts) {
      if (p.thought || !p.text) continue; // never surface the model's reasoning
      text += p.text;
      emit(p.text, "gemini");
    }
    if (candidate?.finishReason) finishReason = candidate.finishReason;
    if (chunk?.usageMetadata) usageMeta = chunk.usageMetadata;
  };

  try {
    const payload = JSON.stringify({
      system_instruction: {
        parts: [{ text: systemFor(body) }],
      },
      contents: [{ parts: [{ text: buildPrompt(body) }] }],
      generationConfig: {
        maxOutputTokens: 8192,
        // Let the model reason deeply before writing the reading
        thinkingConfig: { thinkingBudget: 3072 },
      },
    });
    const hit = await firstResponding(GEMINI_ATTEMPTS, client, deadline, (model, signal) =>
      fetch(`${GEMINI_API}/${model}:streamGenerateContent?alt=sse`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: payload,
        signal,
      })
    );
    if (!hit) {
      console.error("Gemini: every model is overloaded");
      return client.aborted ? null : { kind: "busy" };
    }
    const { res } = hit;
    usedModel = hit.model;
    if (!res.ok && res.status !== 429) {
      const refused = isKeyRefusal(res.status, await res.text().catch(() => ""));
      console.error(`Gemini ${res.status}${refused ? ` (${fromServer ? "server" : "browser"} key refused)` : ""}`);
      return refused ? { kind: "key-rejected" } : null;
    }
    if (usedModel === GEMINI_MODEL) recordGeminiCall(keyId);
    if (res.status === 429) {
      // Google's real quota signal — the body names the enforced limit
      const errBody = await res.json().catch(() => null);
      const { scope, retryAfterMs } = recordGeminiQuotaError(keyId, errBody);
      return { kind: "quota", scope, retryAfterMs };
    }
    if (!res.body) return null;
    recordGeminiSuccess(keyId);
    if (hit.spent.includes(GEMINI_MODEL)) recordGeminiMainSpent(keyId);

    // Server-sent events: one JSON chunk per "data:" line
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        take(buf.slice(0, nl));
        buf = buf.slice(nl + 1);
      }
    }
    take(buf + decoder.decode());
    return text ? reading(finishReason !== "STOP") : null;
  } catch (err) {
    console.error("Gemini call failed", err);
    return text ? reading(true) : null;
  }
}

export async function POST(req: Request) {
  const session = await auth();
  if (!isAllowedEmail(session?.user?.email)) {
    return NextResponse.json({ error: "signed-out" }, { status: 401 });
  }

  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "invalid-request" }, { status: 400 });
  }

  const clientKey = clientKeyOf(req);
  const geminiKeys = geminiKeysFor(req);

  // Aborted when the browser goes away, so the provider stops writing
  const gone = new AbortController();
  if (req.signal.aborted) gone.abort();
  req.signal.addEventListener("abort", () => gone.abort());

  // One pipeline for both response styles: `emit` streams deltas when the
  // client asked for a stream and is a no-op otherwise.
  const run = async (emit: Emit): Promise<{ status: number; payload: Record<string, unknown> }> => {
    const deadline = Date.now() + DEADLINE_MS;
    const done = (provider: "claude" | "gemini", r: Reading) => ({
      status: 200,
      payload: {
        answer: r.text,
        provider,
        model: r.model,
        usage: r.usage,
        incomplete: r.incomplete,
        quota: quotaSnapshot(),
      },
    });
    const claude = await askClaude(body, emit, gone.signal, deadline);
    if (claude) return done("claude", claude);
    let quotaHit: GeminiQuotaHit | null = null;
    let busy = false;
    // A malformed key never reaches Google, but it is refused all the same
    let refused = clientKey !== "" && !looksLikeKey(clientKey);
    for (const { key, fromServer } of geminiKeys) {
      const r = await askGemini(body, key, fromServer, emit, gone.signal, deadline);
      if (r && !("kind" in r)) return done("gemini", r);
      if (r?.kind === "quota") quotaHit ??= r;
      if (r?.kind === "key-rejected") refused = true;
      if (r?.kind === "busy") busy = true;
    }
    if (quotaHit) {
      // Google's own quota signal — a per-minute burst clears by itself, a
      // per-day exhaustion lasts until midnight US-Pacific.
      return {
        status: 429,
        payload: {
          error: quotaHit.scope === "minute" ? "provider-throttled" : "provider-quota",
          retryAfterMs: quotaHit.retryAfterMs,
          quota: quotaSnapshot(),
        },
      };
    }
    return { status: 503, payload: { error: busy ? "provider-busy" : refused ? "key-rejected" : "no-ai-available" } };
  };

  if (!body.stream) {
    try {
      const r = await run(() => {});
      return NextResponse.json(r.payload, { status: r.status });
    } catch {
      return NextResponse.json({ error: "failed" }, { status: 502 });
    }
  }

  const encoder = new TextEncoder();
  let closed = false;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: Record<string, unknown>) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
        } catch {
          closed = true;
          gone.abort();
        }
      };
      try {
        const r = await run((text, provider) => send({ type: "delta", text, provider }));
        send(r.status === 200 ? { type: "done", ...r.payload } : { type: "error", status: r.status, ...r.payload });
      } catch {
        send({ type: "error", status: 502, error: "interrupted" });
      } finally {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // already closed or cancelled by the client
          }
        }
      }
    },
    cancel() {
      closed = true;
      gone.abort();
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      "x-accel-buffering": "no",
    },
  });
}

/**
 * Quota + availability probe (no keys exposed). Returns whether AI assistance
 * is configured, plus the freshest limit figures the server knows: Anthropic's
 * own remaining-requests headers, and the Gemini day count corrected by
 * Google's real 429s. The client polls this on landing, after every 10 AI
 * calls, and hourly.
 */
export async function GET() {
  const session = await auth();
  if (!isAllowedEmail(session?.user?.email)) {
    return NextResponse.json({ error: "signed-out" }, { status: 401 });
  }
  return NextResponse.json(
    {
      claude: Boolean(process.env.ANTHROPIC_API_KEY),
      gemini: Boolean(process.env.GEMINI_API_KEY),
      quota: quotaSnapshot(),
    },
    // Freshness is the whole point — never let a CDN or the browser cache it.
    { headers: { "cache-control": "no-store" } }
  );
}

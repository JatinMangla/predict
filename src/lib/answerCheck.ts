// The second AI's review of an answer. The checker only proposes errors; an
// error counts when its quote is really in the answer and its evidence is
// really in the chart data, so a mistaken checker cannot invent corrections.

import { z } from "zod";

export interface AnswerCheck {
  /** the model that checked, never the one that wrote */
  model: string;
  /** factual statements it compared with the chart */
  checked: number;
  errors: { quote: string; correction: string }[];
}

const Raw = z.object({
  claims: z.array(
    z.object({ quote: z.string(), evidence: z.string().catch(""), verdict: z.string(), correction: z.string().catch("") })
  ),
});

const plain = (s: string): string =>
  s.replace(/[*_#`"“”'‘’]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

const TIME = /(\d{1,2}):(\d{2})(?:\s*([ap])\.?m\b)?/gi;

/** Clock times in a text as minutes; without am/pm both readings count */
function clockTimes(text: string): number[][] {
  const latin = text.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966));
  return [...latin.matchAll(TIME)].map(([, h, m, half]) => {
    const base = (Number(h) % 12) * 60 + Number(m);
    if (half) return [base + (half.toLowerCase() === "p" ? 720 : 0)];
    return Number(h) > 12 ? [base + 720] : [base, base + 720];
  });
}

const NO_SUCH_TIME = {
  en: "This time is not among the timings calculated for you. Ignore it.",
  hi: "यह समय आपके लिए निकाले गए समयों में नहीं है। इसे न मानें।",
};

/**
 * Lines giving a clock time that was never calculated. Exact, so it is done
 * here and not left to a model. Only for answers written from a timetable.
 */
export function inventedTimes(answer: string, source: string, lang: "en" | "hi"): AnswerCheck["errors"] {
  const known = new Set(clockTimes(source).flat());
  if (known.size === 0) return [];
  return answer
    .split("\n")
    .filter((line) => clockTimes(line).some((t) => !t.some((m) => known.has(m))))
    .map((line) => ({
      quote: line.replace(/\*\*/g, "").replace(/^\s*[-#]+\s*/, "").trim().slice(0, 400),
      correction: NO_SUCH_TIME[lang],
    }));
}

/** Parse and prove the checker's reply; null when it is not usable */
export function readCheck(
  reply: string,
  answer: string,
  source: string,
  model: string,
  lang: "en" | "hi" = "en"
): AnswerCheck | null {
  let json: unknown;
  try {
    json = JSON.parse(reply.replace(/^\s*```(?:json)?|```\s*$/g, ""));
  } catch {
    return null;
  }
  const raw = Raw.safeParse(json);
  if (!raw.success) return null;
  const inAnswer = plain(answer);
  const inSource = plain(source);
  const errors = inventedTimes(answer, source, lang);
  for (const { quote, evidence, verdict, correction } of raw.data.claims) {
    if (verdict !== "contradicts" || !correction.trim()) continue;
    const q = plain(quote);
    const e = plain(evidence);
    if (q.length < 6 || e.length < 6 || !inAnswer.includes(q) || !inSource.includes(e)) continue;
    if (errors.some((x) => plain(x.quote).includes(q) || q.includes(plain(x.quote)))) continue;
    errors.push({
      quote: quote.replace(/\*\*/g, "").trim().slice(0, 400),
      correction: correction.replace(/\*\*/g, "").trim().slice(0, 400),
    });
  }
  return { model, checked: Math.max(raw.data.claims.length, errors.length), errors: errors.slice(0, 8) };
}

export const CHECK_PROMPT = (lang: "en" | "hi"): string =>
  [
    "You are a strict fact-checker. The READING was written from the SOURCE by someone else. Find statements in the READING that state a fact differently from the SOURCE.",
    "Go through the READING line by line. For EVERY line that states a checkable fact, add one item to claims: a planet's sign, house, dignity, retrogression or combustion; which house a planet rules; the start or end of a dasha; a transit; bindus; a yoga or dosha; a clock time, date or score.",
    "For each item: quote = the words from the READING that state the fact, copied exactly; evidence = the words from the SOURCE about the same thing, copied exactly (empty if the SOURCE says nothing about it); verdict.",
    "verdict is 'agrees' if they say the same, even in other words, rounded, or with less detail. 'contradicts' only if both cannot be true: a different house, sign, lord, date or time. 'not_in_source' if the SOURCE is silent.",
    "Natal placements and current transits are different things. If the READING does not say which it means and either one fits, the verdict is 'agrees'. A date falls inside a period if it lies between its start and end. Interpretation, prediction and advice are not facts: leave them out. A claim the reading itself calls untrue is not a claim.",
    `correction = for 'contradicts' only, one short sentence in ${lang === "hi" ? "Hindi" : "English"} giving the right fact; otherwise empty.`,
  ].join("\n");

const TEXT = { type: "STRING" };
export const CHECK_SCHEMA = {
  type: "OBJECT",
  properties: {
    claims: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          quote: TEXT,
          evidence: TEXT,
          verdict: { type: "STRING", enum: ["agrees", "contradicts", "not_in_source"] },
          correction: TEXT,
        },
        required: ["quote", "evidence", "verdict", "correction"],
        propertyOrdering: ["quote", "evidence", "verdict", "correction"],
      },
    },
  },
  required: ["claims"],
};

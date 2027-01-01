// The prediction journal's rules: what gets saved from a reading, when a
// prediction is due for judgement, and how the score is worked out. Wording
// and dates are fixed once saved, so a result cannot be bent to fit.

import type { Stretch } from "./astro/outlook";
import { likelihood } from "./astro/outlook";

export type Chance = "high" | "medium" | "low";
export type Result = "yes" | "partly" | "no";

export interface PredictionRecord {
  id?: number;
  profileId: number;
  text: string;
  /** CATEGORIES key, when it is about one life area */
  area?: string;
  /** who said it: this app's calculation, its AI, or the user's own source */
  source: "app" | "ai" | "own";
  /** first and last civil day it covers, "yyyy-mm-dd" */
  start: string;
  end: string;
  chance?: Chance;
  createdAt: number;
  result?: Result;
  note?: string;
  judgedAt?: number;
}

export type Phase = "due" | "running" | "upcoming" | "judged";

export function phaseOf(p: PredictionRecord, today: string): Phase {
  if (p.result) return "judged";
  if (p.end < today) return "due";
  return p.start > today ? "upcoming" : "running";
}

/** The same prediction saved twice is one prediction */
export const sameAs = (a: PredictionRecord, b: PredictionRecord): boolean =>
  a.profileId === b.profileId && a.text === b.text && a.start === b.start && a.end === b.end;

const POINTS: Record<Result, number> = { yes: 1, partly: 0.5, no: 0 };
/** With fewer results than this a percentage says nothing */
export const MIN_FOR_SCORE = 5;

export interface Score {
  count: number;
  yes: number;
  partly: number;
  no: number;
  /** 0–100, or null while there are too few results */
  percent: number | null;
}

export function scoreOf(list: PredictionRecord[]): Score {
  const s: Score = { count: 0, yes: 0, partly: 0, no: 0, percent: null };
  let points = 0;
  for (const p of list) {
    if (!p.result) continue;
    s.count++;
    s[p.result]++;
    points += POINTS[p.result];
  }
  if (s.count >= MIN_FOR_SCORE) s.percent = Math.round((points / s.count) * 100);
  return s;
}

export type Draft = Pick<PredictionRecord, "text" | "start" | "end" | "chance">;

const CHANCE_WORDS: [Chance, RegExp][] = [
  ["high", /\bhigh\b|उच्च|प्रबल/i],
  ["medium", /\bmedium\b|मध्यम/i],
  ["low", /\blow\b|(?:^|[\s(*:])कम(?=[\s).,*:।]|$)/i],
];

const MONTHS: [RegExp, number][] = [
  [/^(jan|जन)/i, 1], [/^(feb|फ़?र|फर)/i, 2], [/^(mar|मार्च)/i, 3], [/^(apr|अप्र)/i, 4], [/^(may|मई)/i, 5], [/^(jun|जून)/i, 6],
  [/^(jul|जुल)/i, 7], [/^(aug|अग)/i, 8], [/^(sep|सित)/i, 9], [/^(oct|अक्)/i, 10], [/^(nov|नव)/i, 11], [/^(dec|दिस)/i, 12],
];
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** Full dates written in a sentence, in order: 25 January 2027, January 25, 2027, 2027-01-25 */
export function datesIn(text: string): string[] {
  const latin = text.replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 0x966));
  const re = /(\d{4})-(\d{2})-(\d{2})|(\d{1,2})(?:st|nd|rd|th)?\s+([^\s\d,.-]{2,}),?\s+(\d{4})|([^\s\d,.-]{2,})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/g;
  const out: string[] = [];
  for (const m of latin.matchAll(re)) {
    const word = m[5] ?? m[7];
    const month = m[1] ? Number(m[2]) : MONTHS.find(([r]) => r.test(word))?.[1];
    const day = Number(m[3] ?? m[4] ?? m[8]);
    const year = Number(m[1] ?? m[6] ?? m[9]);
    if (month && month <= 12 && day >= 1 && day <= 31) out.push(iso(year, month, day));
  }
  return out;
}

/**
 * The points under "What is likely" in an AI reading. The prompt asks for one
 * point per dated window, so a point that states its dates belongs to the
 * window it overlaps most and takes the calculated likelihood. Without dates,
 * matching counts pair them in order; failing that it covers the period.
 */
export function draftsFromReading(
  answer: string,
  stretches: Stretch[],
  period: { start: string; end: string },
  toDate: (ms: number) => string
): Draft[] {
  const lines = answer.split("\n");
  const from = lines.findIndex((l) => /^\s*#{1,4}\s/.test(l) && /likely|संभावित/i.test(l));
  if (from < 0) return [];
  const points: string[] = [];
  for (const line of lines.slice(from + 1)) {
    if (/^\s*#{1,4}\s/.test(line)) break;
    const m = /^\s*[-*•]\s+(.*\S)/.exec(line);
    if (m) points.push(m[1].replace(/\*\*/g, ""));
  }
  const matched = points.length === stretches.length;
  const windows = stretches.map((s) => ({ start: toDate(s.startMs), end: toDate(s.endMs - 1), lean: s.lean }));
  const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000 + 1;
  return points.flatMap((text, i): Draft[] => {
    const named = datesIn(text).sort();
    if (named.length >= 2) {
      const start = named[0] < period.start ? period.start : named[0];
      const end = named[named.length - 1] > period.end ? period.end : named[named.length - 1];
      if (start <= end) {
        const overlap = (w: (typeof windows)[number]) => days(w.start > start ? w.start : start, w.end < end ? w.end : end);
        const best = [...windows].sort((a, b) => overlap(b) - overlap(a))[0];
        const chance = best && overlap(best) > 0 ? likelihood(best.lean) : null;
        return chance ? [{ text, start, end, chance }] : [];
      }
    }
    if (!matched) {
      const chance = CHANCE_WORDS.find(([, re]) => re.test(text))?.[0];
      return [{ text, ...period, chance }];
    }
    const s = stretches[i];
    const chance = likelihood(s.lean);
    // "nothing much will happen" cannot be judged as a prediction
    return chance ? [{ text, start: toDate(s.startMs), end: toDate(s.endMs - 1), chance }] : [];
  });
}

// The calculated answer to "how does this area look in this period?". Three
// independent witnesses — the birth chart, the running dashas, the slow
// transits — each say help, neutral or hinder. The balance is the
// verdict, and how far it tips is the confidence. The AI explains this verdict; it does not get to choose one.

import type { Kundli, PlanetId } from "./types";
import { ASPECTS, EXALTATION, OWN_SIGNS, PLANET_NAMES, SIGN_LORDS, SIGN_NAMES } from "./constants";
import { judgeTransit, type TransitJudgement } from "./chartJudgement";
import { siderealLongitude } from "./ephemeris";
import type { PrecisionFunnel } from "./precisionTiming";

const DAY_MS = 86_400_000;

export type Say = 1 | 0 | -1;
export type Verdict = "favourable" | "mixed" | "unfavourable";
export type Confidence = "high" | "medium" | "low";

export interface Stay {
  planet: PlanetId;
  sign: number;
  startMs: number;
  endMs: number;
  judgement: TransitJudgement;
  /** asked houses it occupies or aspects from there */
  touches: number[];
}

/** A stretch in which the three witnesses do not change */
export interface Stretch {
  startMs: number;
  endMs: number;
  /** -3 … 3: the balance of chart, dasha and transits in this stretch */
  lean: number;
}

export interface Outlook {
  verdict: Verdict;
  confidence: Confidence;
  chart: { say: Say; score: number };
  dasha: { say: Say; score: number };
  transit: { say: Say; score: number };
  stays: Stay[];
  /** the period cut where the balance changes, in date order */
  stretches: Stretch[];
}

export interface Area {
  houses: number[];
  karakas: PlanetId[];
  varga: string;
}

const SLOW: PlanetId[] = ["Jupiter", "Saturn", "Rahu"];

/** Where the slow planets are through the period, sign by sign */
export function slowStays(kundli: Kundli, houses: number[], fromMs: number, toMs: number): Stay[] {
  const signAt = (p: PlanetId, t: number) => Math.floor(siderealLongitude(p, t) / 30) % 12;
  return SLOW.flatMap((planet) => {
    const out: Stay[] = [];
    let start = fromMs;
    let sign = signAt(planet, fromMs);
    const close = (endMs: number) => {
      const judgement = judgeTransit(kundli, planet, sign);
      const seen = [judgement.houseFromLagna, ...ASPECTS[planet].map((a) => ((judgement.houseFromLagna + a - 2) % 12) + 1)];
      out.push({ planet, sign, startMs: start, endMs, judgement, touches: houses.filter((h) => seen.includes(h)) });
    };
    for (let t = fromMs; t < toMs; ) {
      const next = Math.min(t + 3 * DAY_MS, toMs);
      const s = signAt(planet, next);
      if (s !== sign) {
        let lo = t;
        let hi = next;
        while (hi - lo > 3_600_000) {
          const mid = (lo + hi) / 2;
          if (signAt(planet, mid) === sign) lo = mid;
          else hi = mid;
        }
        close(hi);
        start = hi;
        sign = s;
      }
      t = next;
    }
    close(toMs);
    return out;
  });
}

/** How likely the good (or bad) result of a stretch is */
export const likelihood = (lean: number): Confidence | null =>
  Math.abs(lean) >= 3 ? "high" : Math.abs(lean) === 2 ? "medium" : lean ? "low" : null;

const DASHA_AT = [42, 22] as const;
const TRANSIT_AT = [12, -8] as const;
/** Shorter stretches are joined to their neighbour */
const MIN_STRETCH_MS = 5 * DAY_MS;

function cutStretches(funnel: PrecisionFunnel, stays: Stay[], chart: Say, fromMs: number, toMs: number): Stretch[] {
  const inside = (t: number) => t > fromMs && t < toMs;
  const cuts = new Set([fromMs, toMs]);
  for (const w of [...funnel.step3, ...stays]) for (const t of [w.startMs, w.endMs]) if (inside(t)) cuts.add(t);
  const edges = [...cuts].sort((a, b) => a - b);
  const out: Stretch[] = [];
  for (let i = 1; i < edges.length; i++) {
    const [startMs, endMs] = [edges[i - 1], edges[i]];
    const mid = (startMs + endMs) / 2;
    const at = <T extends { startMs: number; endMs: number }>(x: T) => x.startMs <= mid && x.endMs > mid;
    const dasha = funnel.step3.find(at);
    const reach = stays.filter((s) => at(s) && s.touches.length);
    const push = reach.length ? reach.reduce((a, s) => a + s.judgement.score, 0) / reach.length : 0;
    const lean =
      chart + (dasha ? say(dasha.relevance, ...DASHA_AT) : 0) + (reach.length ? say(push, ...TRANSIT_AT) : 0);
    const last = out.at(-1);
    if (last && (last.lean === lean || endMs - startMs < MIN_STRETCH_MS)) last.endMs = endMs;
    else out.push({ startMs, endMs, lean });
  }
  return out;
}

const say = (score: number, good: number, bad: number): Say => (score >= good ? 1 : score < bad ? -1 : 0);

export function areaOutlook(kundli: Kundli, area: Area, funnel: PrecisionFunnel, toMs: number): Outlook {
  const { fromMs } = funnel.scope;

  // Average relevance of the running lords, each weighted by its days
  let weighted = 0;
  let span = 0;
  for (const w of funnel.step3) {
    const ms = Math.min(w.endMs, toMs) - Math.max(w.startMs, fromMs);
    if (ms <= 0) continue; // the yearly view also lists later periods
    weighted += w.relevance * ms;
    span += ms;
  }
  const dashaScore = span ? Math.round(weighted / span) : 0;

  // Only slow planets that reach the asked houses have a say
  const stays = slowStays(kundli, area.houses, fromMs, toMs);
  let push = 0;
  let days = 0;
  for (const s of stays) {
    if (!s.touches.length) continue;
    push += s.judgement.score * (s.endMs - s.startMs);
    days += s.endMs - s.startMs;
  }
  const transitScore = days ? Math.round(push / days) : 0;

  const chart = { say: say(funnel.step2.score, 58, 48), score: funnel.step2.score };
  const dasha = { say: say(dashaScore, ...DASHA_AT), score: dashaScore };
  const transit = { say: days ? say(transitScore, ...TRANSIT_AT) : (0 as Say), score: transitScore };

  // The balance gives the direction; how far it tips gives the confidence
  const sum = chart.say + dasha.say + transit.say;
  const verdict: Verdict = sum > 0 ? "favourable" : sum < 0 ? "unfavourable" : "mixed";
  const confidence: Confidence = Math.abs(sum) === 3 ? "high" : Math.abs(sum) === 2 ? "medium" : "low";
  const stretches = cutStretches(funnel, stays, chart.say, fromMs, toMs);
  return { verdict, confidence, chart, dasha, transit, stays, stretches };
}

/** The divisional chart that refines the area, read for its lords and karakas */
export function vargaEvidence(kundli: Kundli, area: Area): string[] {
  const chart = kundli.vargas[area.varga];
  const lagna = chart?.find((v) => v.planet === "Lagna")?.sign;
  if (!chart || lagna === undefined) return [];
  const roles = new Map<PlanetId, string[]>();
  const add = (p: PlanetId, role: string) => roles.set(p, [...(roles.get(p) ?? []), role]);
  for (const h of area.houses) add(SIGN_LORDS[(kundli.lagna.sign + h - 1) % 12], `D1 H${h} lord`);
  for (const k of area.karakas) add(k, "karaka");
  return [
    `${area.varga} lagna: ${SIGN_NAMES[lagna].en}`,
    ...[...roles].map(([p, r]) => {
      const sign = chart.find((v) => v.planet === p)!.sign;
      const exalted = EXALTATION[p]?.sign;
      const state =
        exalted === sign
          ? "exalted"
          : exalted !== undefined && (exalted + 6) % 12 === sign
            ? "debilitated"
            : OWN_SIGNS[p].includes(sign)
              ? "own sign"
              : `sign of ${PLANET_NAMES[SIGN_LORDS[sign]].en}`;
      return `${PLANET_NAMES[p].en} (${r.join(", ")}): ${SIGN_NAMES[sign].en}, ${state}, house ${((sign - lagna + 12) % 12) + 1} of ${area.varga}`;
    }),
  ];
}

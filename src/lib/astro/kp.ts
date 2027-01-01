// Krishnamurti Paddhati (KP): Placidus cusps, sign / star / sub / sub-sub
// lords, four-level significators, ruling planets and cuspal promise.
//
// Ayanamsa: "Krishnamurti" as defined in Swiss Ephemeris (SE_SIDM_KRISHNAMURTI,
// sweph.h: 360° − 337.636111° = 22°21′50″ at JD 2415020.0, Newcomb
// precession). It is the value most software labels "KP" and sits about
// 5′48″ below Lahiri. KP's sub divisions are as small as 40′, so reading them
// on Lahiri would move some lords; the rest of the app stays on Lahiri.

import type { Kundli, PlanetId } from "./types";
import { DASHA_ORDER, DASHA_YEARS, DEG, PLANETS, SIGN_LORDS, norm360 } from "./constants";
import { nutation, trueObliquity } from "./ayanamsa";
import { sunriseSunset, tropicalLongitude } from "./ephemeris";
import { SiderealTime } from "astronomy-engine";

/* ---------------------------------------------------------------- ayanamsa */

const J1900_MS = Date.UTC(1899, 11, 31, 12); // JD 2415020.0
const CENTURY_MS = 36525 * 86400 * 1000;
const KP_AT_J1900 = 360 - 337.636111;

/** Mean KP (Krishnamurti) ayanamsa, degrees */
export function kpAyanamsa(utcMs: number): number {
  const T = (utcMs - J1900_MS) / CENTURY_MS;
  // Newcomb general precession: 5025.64″ + 2.22″·T per century
  return KP_AT_J1900 + (5025.64 * T + 1.11 * T * T) / 3600;
}

/** Value to subtract from a true-equinox-of-date tropical longitude */
export function kpTrueAyanamsa(utcMs: number): number {
  return kpAyanamsa(utcMs) + nutation(utcMs).dPsi;
}

/* ------------------------------------------------------------------- lords */

export interface KpLords {
  signLord: PlanetId;
  starLord: PlanetId;
  subLord: PlanetId;
  subSubLord: PlanetId;
}

// Integer grid of 1/3 arcsecond: every sub and sub-sub boundary lands on it.
const UNITS_PER_DEG = 10800;
const ZODIAC_UNITS = 360 * UNITS_PER_DEG;
const SIGN_UNITS = 30 * UNITS_PER_DEG;
const STAR_UNITS = ZODIAC_UNITS / 27; // 144000

/** Length of a lord's sub inside one nakshatra, in grid units */
const subUnits = (lord: PlanetId) => (STAR_UNITS / 120) * DASHA_YEARS[lord];

/** Longitude on the grid; floating noise next to a boundary is snapped to it */
function toUnits(longitude: number): number {
  const u = norm360(longitude) * UNITS_PER_DEG;
  const r = Math.round(u);
  return (Math.abs(u - r) < 1e-5 ? r : u) % ZODIAC_UNITS;
}

/** Which Vimshottari part (starting at `first`) holds `offset` of `total` */
function part(first: PlanetId, offset: number, total: number) {
  const start = DASHA_ORDER.indexOf(first);
  let from = 0;
  for (let i = 0; ; i++) {
    const lord = DASHA_ORDER[(start + i) % 9];
    const length = (total * DASHA_YEARS[lord]) / 120;
    if (offset < from + length || i === 8) return { lord, offset: offset - from, length };
    from += length;
  }
}

export function kpLords(longitude: number): KpLords {
  const u = toUnits(longitude);
  const star = Math.floor(u / STAR_UNITS);
  const starLord = DASHA_ORDER[star % 9];
  const sub = part(starLord, u - star * STAR_UNITS, STAR_UNITS);
  const subSub = part(sub.lord, sub.offset, sub.length);
  return {
    signLord: SIGN_LORDS[Math.floor(u / SIGN_UNITS)],
    starLord,
    subLord: sub.lord,
    subSubLord: subSub.lord,
  };
}

export interface KpSubSegment {
  /** KP horary number, 1–249 */
  no: number;
  /** degrees of the zodiac */
  from: number;
  to: number;
  signLord: PlanetId;
  starLord: PlanetId;
  subLord: PlanetId;
}

/** The 249 horary subs: 243 subs, six of them cut in two by a sign boundary */
export function kpSubTable(): KpSubSegment[] {
  const out: KpSubSegment[] = [];
  let cursor = 0;
  for (let star = 0; star < 27; star++) {
    const starLord = DASHA_ORDER[star % 9];
    const start = DASHA_ORDER.indexOf(starLord);
    for (let i = 0; i < 9; i++) {
      const subLord = DASHA_ORDER[(start + i) % 9];
      const end = cursor + subUnits(subLord);
      while (cursor < end) {
        const signEnd = (Math.floor(cursor / SIGN_UNITS) + 1) * SIGN_UNITS;
        const to = Math.min(end, signEnd);
        out.push({
          no: out.length + 1,
          from: cursor / UNITS_PER_DEG,
          to: to / UNITS_PER_DEG,
          signLord: SIGN_LORDS[Math.floor(cursor / SIGN_UNITS)],
          starLord,
          subLord,
        });
        cursor = to;
      }
    }
  }
  return out;
}

/* ---------------------------------------------------------------- Placidus */

/** Tropical longitude of the ecliptic point with right ascension `ra` */
function eclipticFromRa(ra: number, eps: number): number {
  return norm360(Math.atan2(Math.sin(ra * DEG), Math.cos(ra * DEG) * Math.cos(eps * DEG)) / DEG);
}

/**
 * Twelve tropical Placidus cusps (index 0 = cusp 1) from the sidereal time at
 * the place (RAMC, degrees), obliquity and latitude. Returns null inside the
 * polar circles, where some degrees never rise and the system is undefined.
 *
 * Cusps 11, 12, 2 and 3 trisect the semi-arcs: cusp 11 is the ecliptic point
 * one third of its OWN diurnal semi-arc east of the meridian, and so on. Its
 * semi-arc depends on the answer, so each is solved by fixed-point iteration;
 * outside the polar circles the map contracts by at least 2/3 per step.
 */
export function placidusCusps(ramc: number, eps: number, latitude: number): number[] | null {
  if (!Number.isFinite(ramc + eps + latitude) || Math.abs(latitude) >= 90 - eps) return null;
  const k = Math.tan(latitude * DEG) * Math.tan(eps * DEG);

  // offset: RA from RAMC for a point with ascensional difference `ad`
  const solve = (offset: (ad: number) => number): number => {
    let ra = ramc + offset(0);
    for (let i = 0; i < 200; i++) {
      // for an ecliptic point tan(declination) = tan(eps)·sin(RA)
      const x = Math.max(-1, Math.min(1, k * Math.sin(ra * DEG)));
      const next = ramc + offset(Math.asin(x) / DEG);
      const done = Math.abs(next - ra) < 1e-10;
      ra = next;
      if (done) break;
    }
    return eclipticFromRa(ra, eps);
  };

  const c11 = solve((ad) => (90 + ad) / 3);
  const c12 = solve((ad) => (2 * (90 + ad)) / 3);
  const c2 = solve((ad) => 180 - (2 * (90 - ad)) / 3);
  const c3 = solve((ad) => 180 - (90 - ad) / 3);
  const mc = eclipticFromRa(ramc, eps);
  const asc = norm360(
    Math.atan2(
      Math.cos(ramc * DEG),
      -(Math.sin(ramc * DEG) * Math.cos(eps * DEG) + Math.tan(latitude * DEG) * Math.sin(eps * DEG))
    ) / DEG
  );
  const opp = (x: number) => norm360(x + 180);
  return [asc, c2, c3, opp(mc), opp(c11), opp(c12), opp(asc), opp(c2), opp(c3), mc, c11, c12];
}

/** House (1–12) whose span, cusp to next cusp, holds the longitude */
export function kpHouseOf(longitude: number, cusps: number[]): number {
  for (let i = 0; i < 12; i++) {
    if (norm360(longitude - cusps[i]) < norm360(cusps[(i + 1) % 12] - cusps[i])) return i + 1;
  }
  return 12;
}

/* ------------------------------------------------------------------- chart */

export interface KpPoint extends KpLords {
  /** KP sidereal longitude */
  longitude: number;
  sign: number;
  degInSign: number;
}

export interface KpCusp extends KpPoint {
  house: number;
}

export interface KpPlanet extends KpPoint {
  id: PlanetId;
  /** house by cusps, not whole sign */
  house: number;
  retrograde: boolean;
}

export interface KpLevels {
  /** planets in the star of the occupants */
  A: PlanetId[];
  /** occupants */
  B: PlanetId[];
  /** planets in the star of the owner */
  C: PlanetId[];
  /** owner (lord of the sign on the cusp) */
  D: PlanetId[];
}

export interface KpHouseSignificators extends KpLevels {
  house: number;
}

export interface KpPlanetSignifies {
  A: number[];
  B: number[];
  C: number[];
  D: number[];
  /** union of the four levels, ascending */
  all: number[];
}

export type KpChart =
  | { available: false; reason: "polar"; ayanamsa: number }
  | {
      available: true;
      ayanamsa: number;
      cusps: KpCusp[];
      planets: KpPlanet[];
      significators: KpHouseSignificators[];
      planetSignifies: Record<PlanetId, KpPlanetSignifies>;
    };

const isNode = (p: PlanetId) => p === "Rahu" || p === "Ketu";

function point(longitude: number): KpPoint {
  const lon = norm360(longitude);
  const u = toUnits(lon);
  const sign = Math.floor(u / SIGN_UNITS);
  return { longitude: lon, sign, degInSign: (u % SIGN_UNITS) / UNITS_PER_DEG, ...kpLords(lon) };
}

/** Right ascension of the meridian (degrees), east-positive longitude */
function ramcAt(utcMs: number, longitude: number): number {
  return norm360(SiderealTime(new Date(utcMs)) * 15 + longitude);
}

/**
 * Significators. Rahu and Ketu own no sign, so each also acts as agent of its
 * sign lord and of the planets sharing its sign: where an agent is an occupant
 * (B) or owner (D) of a house, the node is added at that same level. Aspects
 * are not counted, and agency is not passed on to the star levels A and C.
 */
function significatorsOf(cusps: KpCusp[], planets: KpPlanet[]): KpHouseSignificators[] {
  const agents = planets
    .filter((p) => isNode(p.id))
    .map((node) => ({
      id: node.id,
      of: new Set<PlanetId>([
        node.signLord,
        ...planets.filter((p) => !isNode(p.id) && p.sign === node.sign).map((p) => p.id),
      ]),
    }));

  return cusps.map((cusp) => {
    const occupants = planets.filter((p) => p.house === cusp.house).map((p) => p.id);
    const owner = cusp.signLord;
    const inStarOf = (lords: PlanetId[]) =>
      planets.filter((p) => lords.includes(p.starLord)).map((p) => p.id);
    const withAgents = (list: PlanetId[]) => {
      const extra = agents
        .filter((a) => !list.includes(a.id) && list.some((p) => a.of.has(p)))
        .map((a) => a.id);
      return [...list, ...extra];
    };
    return {
      house: cusp.house,
      A: inStarOf(occupants),
      B: withAgents(occupants),
      C: inStarOf([owner]),
      D: withAgents([owner]),
    };
  });
}

function signifiesOf(significators: KpHouseSignificators[]): Record<PlanetId, KpPlanetSignifies> {
  const entries = PLANETS.map((p) => {
    const at = (level: keyof KpLevels) =>
      significators.filter((s) => s[level].includes(p)).map((s) => s.house);
    const levels = { A: at("A"), B: at("B"), C: at("C"), D: at("D") };
    const all = [...new Set([...levels.A, ...levels.B, ...levels.C, ...levels.D])].sort((a, b) => a - b);
    return [p, { ...levels, all }] as const;
  });
  return Object.fromEntries(entries) as Record<PlanetId, KpPlanetSignifies>;
}

export function kpChart(kundli: Kundli): KpChart {
  const { utcMs } = kundli;
  const ayanamsa = kpTrueAyanamsa(utcMs);
  const tropical = placidusCusps(
    ramcAt(utcMs, kundli.birth.longitude),
    trueObliquity(utcMs),
    kundli.birth.latitude
  );
  if (!tropical) return { available: false, reason: "polar", ayanamsa };

  const cusps: KpCusp[] = tropical.map((lon, i) => ({ house: i + 1, ...point(lon - ayanamsa) }));
  const cuspLons = cusps.map((c) => c.longitude);
  const planets: KpPlanet[] = kundli.planets.map((p) => {
    const at = point(p.tropicalLongitude - ayanamsa);
    return { id: p.id, retrograde: p.retrograde, house: kpHouseOf(at.longitude, cuspLons), ...at };
  });
  const significators = significatorsOf(cusps, planets);
  return {
    available: true,
    ayanamsa,
    cusps,
    planets,
    significators,
    planetSignifies: signifiesOf(significators),
  };
}

/* ----------------------------------------------------------- ruling planets */

/** Weekday lords, 0 = Sunday */
const DAY_LORDS: PlanetId[] = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"];

export interface KpRulingPlanets {
  dayLord: PlanetId;
  /** Vedic weekday (sunrise to sunrise), 0 = Sunday */
  weekday: number;
  moon: KpPoint;
  lagna: KpPoint;
}

/**
 * Ruling planets for an instant and place. The moon and lagna entries carry
 * sign, star, sub and sub-sub lords. The day runs from sunrise; where the Sun
 * does not rise that date, the calendar date by local mean time is used.
 */
export function rulingPlanets(utcMs: number, latitude: number, longitude: number): KpRulingPlanets {
  const solar = new Date(utcMs + (longitude / 15) * 3600 * 1000);
  const { sunrise } = sunriseSunset(utcMs, latitude, longitude);
  const beforeSunrise = sunrise !== undefined && utcMs < sunrise;
  const weekday = (solar.getUTCDay() + (beforeSunrise ? 6 : 0)) % 7;

  const ayanamsa = kpTrueAyanamsa(utcMs);
  const ramc = ramcAt(utcMs, longitude) * DEG;
  const eps = trueObliquity(utcMs) * DEG;
  const asc =
    Math.atan2(
      Math.cos(ramc),
      -(Math.sin(ramc) * Math.cos(eps) + Math.tan(latitude * DEG) * Math.sin(eps))
    ) / DEG;

  return {
    dayLord: DAY_LORDS[weekday],
    weekday,
    moon: point(tropicalLongitude("Moon", utcMs) - ayanamsa),
    lagna: point(asc - ayanamsa),
  };
}

/* ----------------------------------------------------------- cuspal promise */

/**
 * Favourable houses per life area, keyed like CategoryDef.key. The FIRST house
 * is the primary cusp whose sub lord is judged. These are KP's groupings, which
 * differ from CategoryDef.houses (health, for one, must not favour 6 and 8).
 * "family" is read for children, "obstacles" for overcoming opposition.
 */
export const KP_AREA_HOUSES: Record<string, number[]> = {
  career: [10, 2, 6, 11],
  wealth: [2, 6, 11],
  marriage: [7, 2, 11],
  health: [1, 5, 11],
  education: [4, 9, 11],
  family: [5, 2, 11],
  property: [4, 11, 12],
  foreign: [12, 3, 9],
  obstacles: [6, 11],
  spirituality: [9, 5, 12],
};

export type KpVerdict = "promised" | "partly" | "not-shown";

export interface KpPromise {
  cusp: number;
  subLord: PlanetId;
  favourable: number[];
  /** favourable houses the sub lord signifies */
  matched: number[];
  verdict: KpVerdict;
}

/**
 * Does the sub lord of the primary cusp (houses[0]) signify the favourable
 * houses? Two or more of them: promised. One: partly. None: not shown. This is
 * a first-level check: it does not weigh opposing houses or timing.
 * Returns null when the chart has no cusps.
 */
export function cuspalPromise(chart: KpChart, houses: number[]): KpPromise | null {
  if (!chart.available || houses.length === 0) return null;
  const cusp = houses[0];
  const subLord = chart.cusps[cusp - 1].subLord;
  const matched = houses.filter((h) => chart.planetSignifies[subLord].all.includes(h));
  const verdict = matched.length >= 2 ? "promised" : matched.length === 1 ? "partly" : "not-shown";
  return { cusp, subLord, favourable: houses, matched, verdict };
}

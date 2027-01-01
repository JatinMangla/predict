// Varshaphal — the Tajika annual chart.
//
// Rules follow Balabhadra's Hayanaratna (M. Gansten's translation) and
// Neelakantha's tradition as usually taught; where authorities differ, the
// choice made here is written next to the code. Conventions:
//   • the year begins at the SIDEREAL (true Lahiri) solar return
//   • the annual chart is cast for the BIRTH place unless `where` is given
//   • whole-sign houses, as everywhere else in the app

import { Body, Equator, Horizon, Observer } from "astronomy-engine";
import type { Dignity, Kundli, PlanetId, PlanetPosition, VargaChart } from "./types";
import {
  angleDiff,
  COMBUSTION_ORB,
  DASHA_YEARS,
  EXALTATION,
  norm360,
  PLANETS,
  SAPTA_GRAHAS,
  SIGN_LORDS,
} from "./constants";
import { ascendantSidereal, planetSpeed, siderealLongitude, tropicalLongitude } from "./ephemeris";
import { nakshatraFraction, nakshatraOf, padaOf } from "./nakshatra";
import { dignityOf } from "./strength";
import { vargaSign } from "./vargas";

const DAY_MS = 86400000;
const SIDEREAL_YEAR_DAYS = 365.256363;

export interface Where {
  latitude: number;
  longitude: number;
}

// ---------------------------------------------------------------------------
// Solar return
// ---------------------------------------------------------------------------

/** Instant at which the sidereal Sun is back at its natal longitude, `n` years on */
export function solarReturnMs(kundli: Kundli, n: number): number {
  const natal = siderealLongitude("Sun", kundli.utcMs);
  let t = kundli.utcMs + n * SIDEREAL_YEAR_DAYS * DAY_MS;
  // Newton iteration with the mean solar rate; converges geometrically
  for (let i = 0; i < 20; i++) {
    const step = (angleDiff(natal, siderealLongitude("Sun", t)) / 0.985609) * DAY_MS;
    t += step;
    if (Math.abs(step) < 50) break;
  }
  return Math.round(t);
}

const birthYear = (kundli: Kundli) => Number(kundli.birth.localDateTime.slice(0, 4));

/** The `year` argument of the varsha that is running at an instant */
export function varshaYearAt(kundli: Kundli, atMs: number): number {
  const first = birthYear(kundli);
  let year = Math.max(first, new Date(atMs).getUTCFullYear() + 1);
  while (year > first && solarReturnMs(kundli, year - first) > atMs) year--;
  return year;
}

// ---------------------------------------------------------------------------
// Tajika aspects — counted by sign, inclusively, from planet to planet
// ---------------------------------------------------------------------------

export type AspectKind = "conjunction" | "friendly" | "inimical";

export interface TajikaAspect {
  /** inclusive sign count 1–12 from the first sign to the second */
  house: number;
  kind: AspectKind;
  /** Samarasimha's base value out of 60, used only to compare aspects */
  points: number;
}

const ASPECT_TABLE: Record<number, [AspectKind, number]> = {
  1: ["conjunction", 60],
  3: ["friendly", 40],
  4: ["inimical", 15],
  5: ["friendly", 45],
  7: ["inimical", 60],
  9: ["friendly", 45],
  10: ["inimical", 15],
  11: ["friendly", 10],
};

const houseFrom = (from: number, to: number) => ((to - from + 12) % 12) + 1;

/** Aspect between two signs; null for the 2nd, 6th, 8th and 12th */
export function tajikaAspect(fromSign: number, toSign: number): TajikaAspect | null {
  const house = houseFrom(fromSign, toSign);
  const row = ASPECT_TABLE[house];
  return row ? { house, kind: row[0], points: row[1] } : null;
}

// ---------------------------------------------------------------------------
// Pancha-vargiya bala
// ---------------------------------------------------------------------------

/** Hadda (term) lords of each sign as [lord, degrees] (Hayanaratna 2.5) */
const HADDA_ROWS = [
  "Ju6 Ve6 Me8 Ma5 Sa5", "Ve8 Me6 Ju8 Sa5 Ma3", "Me6 Ve6 Ju5 Ma7 Sa6", "Ma7 Ve6 Me6 Ju7 Sa4",
  "Ju6 Ve5 Sa7 Me6 Ma6", "Me7 Ve10 Ju4 Ma7 Sa2", "Sa6 Me8 Ju7 Ve7 Ma2", "Ma7 Ve4 Me8 Ju5 Sa6",
  "Ju12 Ve5 Me4 Ma5 Sa4", "Me7 Ju7 Ve8 Sa4 Ma4", "Me7 Ve6 Ju7 Ma5 Sa5", "Ve12 Ju4 Me3 Ma9 Sa2",
];
const ABBR: Record<string, PlanetId> = { Ma: "Mars", Me: "Mercury", Ju: "Jupiter", Ve: "Venus", Sa: "Saturn" };

export const HADDA: { lord: PlanetId; degrees: number }[][] = HADDA_ROWS.map((row) =>
  row.split(" ").map((c) => ({ lord: ABBR[c.slice(0, 2)], degrees: Number(c.slice(2)) }))
);

export function haddaLord(lon: number): PlanetId {
  const deg = norm360(lon) % 30;
  let end = 0;
  for (const part of HADDA[Math.floor(norm360(lon) / 30) % 12]) {
    end += part.degrees;
    if (deg < end) return part.lord;
  }
  return "Saturn";
}

/** Tajika decans run in Chaldean order from Mars at 0° Aries */
const CHALDEAN: PlanetId[] = ["Mars", "Sun", "Venus", "Mercury", "Moon", "Saturn", "Jupiter"];

export function drekkanaLord(lon: number): PlanetId {
  return CHALDEAN[Math.floor(norm360(lon) / 10) % 7];
}

export type BalaClass = "weak" | "middling" | "full";

export interface PanchaVargiyaBala {
  griha: number;
  uccha: number;
  hadda: number;
  drekkana: number;
  navamsa: number;
  /** sum / 4, out of 20 */
  total: number;
  /** thresholds for the year lord: ≤6 little, ≤12 middling, above full */
  grade: BalaClass;
}

function panchaVargiya(id: PlanetId, planets: PlanetPosition[]): PanchaVargiyaBala {
  const p = planets.find((x) => x.id === id)!;
  // Tajika friendship is temporal: 3/5/9/11 friend, 2/6/8/12 neutral,
  // 1/4/7/10 enemy. Points fall to 3/4, 1/2 and 1/4 of the own-division value.
  const share = (lord: PlanetId) => {
    if (lord === id) return 1;
    const h = houseFrom(p.sign, planets.find((x) => x.id === lord)!.sign);
    if ([3, 5, 9, 11].includes(h)) return 0.75;
    return [2, 6, 8, 12].includes(h) ? 0.5 : 0.25;
  };
  const ex = EXALTATION[id]!;
  const fall = norm360(ex.sign * 30 + ex.deg + 180);
  const griha = 30 * share(SIGN_LORDS[p.sign]);
  const uccha = Math.abs(angleDiff(p.longitude, fall)) / 9;
  const hadda = 15 * share(haddaLord(p.longitude));
  const drekkana = 10 * share(drekkanaLord(p.longitude));
  const navamsa = 5 * share(SIGN_LORDS[vargaSign(p.longitude, "D9")]);
  const total = (griha + uccha + hadda + drekkana + navamsa) / 4;
  return {
    griha,
    uccha,
    hadda,
    drekkana,
    navamsa,
    total,
    grade: total <= 6 ? "weak" : total <= 12 ? "middling" : "full",
  };
}

// ---------------------------------------------------------------------------
// Year lord
// ---------------------------------------------------------------------------

/** Triplicity rulers of the rising sign (Manittha's table) */
const TRIRASI_DAY: PlanetId[] = [
  "Sun", "Venus", "Saturn", "Venus", "Jupiter", "Moon",
  "Mercury", "Mars", "Saturn", "Mars", "Jupiter", "Moon",
];
const TRIRASI_NIGHT: PlanetId[] = [
  "Jupiter", "Moon", "Mercury", "Mars", "Sun", "Venus",
  "Saturn", "Venus", "Saturn", "Mars", "Jupiter", "Moon",
];

export type Office = "muntha" | "annualLagna" | "triRashi" | "dayNight" | "natalLagna";

export interface OfficeBearer {
  office: Office;
  planet: PlanetId;
  bala: PanchaVargiyaBala;
  /** aspect on the annual lagna; null = does not see it */
  aspect: TajikaAspect | null;
}

export type YearLordReason =
  | "strongest" // strongest office bearer that aspects the lagna
  | "noneAspect" // nobody aspects: the muntha lord takes the year
  | "moonIthasala" // Moon was chosen: planet in Ithasala with it
  | "moonSignLord"; // Moon was chosen, no Ithasala: lord of Moon's sign

/**
 * Strongest bala among those aspecting the lagna; ties go to the stronger
 * aspect, then to more offices held, then to the muntha lord.
 */
function chooseBearer(bearers: OfficeBearer[]): PlanetId | null {
  const held = (id: PlanetId) => bearers.filter((b) => b.planet === id).length;
  const munthaLord = bearers.find((b) => b.office === "muntha")!.planet;
  const ranked = bearers
    .filter((b) => b.aspect)
    .sort((a, b) => {
      if (Math.abs(a.bala.total - b.bala.total) > 0.01) return b.bala.total - a.bala.total;
      return (
        b.aspect!.points - a.aspect!.points ||
        held(b.planet) - held(a.planet) ||
        Number(b.planet === munthaLord) - Number(a.planet === munthaLord)
      );
    });
  return ranked[0]?.planet ?? null;
}

// ---------------------------------------------------------------------------
// Tajika yogas
// ---------------------------------------------------------------------------

/** Orbs of light (deeptamsa) in degrees */
export const DEEPTAMSA: Partial<Record<PlanetId, number>> = {
  Sun: 15, Moon: 12, Mars: 8, Mercury: 7, Jupiter: 9, Venus: 7, Saturn: 9,
};

/** What the yoga rules need to know about a planet */
export interface YogaBody {
  id: PlanetId;
  sign: number;
  degInSign: number;
  /** degrees per day, negative when retrograde */
  speed: number;
}

export type TajikaYogaType =
  | "ithasala"
  | "ishrafa"
  | "nakta"
  | "yamaya"
  | "manau"
  | "kamboola";

export interface TajikaYoga {
  type: TajikaYogaType;
  /** the two significators: lagna lord and house lord */
  planets: [PlanetId, PlanetId];
  /** houses whose matters the second significator stands for */
  houses: number[];
  /** transferring, breaking or supporting planet */
  via?: PlanetId;
  /** Ithasala within one degree (purna) */
  exact?: boolean;
}

/** Half the sum of the two orbs — the usual way of combining them */
const pairOrb = (a: PlanetId, b: PlanetId) => (DEEPTAMSA[a]! + DEEPTAMSA[b]!) / 2;

const withinOrb = (a: YogaBody, b: YogaBody) =>
  Math.abs(a.degInSign - b.degInSign) <= pairOrb(a.id, b.id);

/**
 * Applying (ithasala) or separating (ishrafa) between two planets that aspect
 * each other. The swifter one (by true motion) applies while its degree is
 * behind, or less than 1° past, the slower. A retrograde swifter planet gives
 * neither.
 */
export function ithasalaBetween(
  a: YogaBody,
  b: YogaBody
): { type: "ithasala" | "ishrafa"; exact: boolean; fast: PlanetId } | null {
  const [fast, slow] = Math.abs(a.speed) >= Math.abs(b.speed) ? [a, b] : [b, a];
  if (fast.speed < 0 || !tajikaAspect(fast.sign, slow.sign)) return null;
  const behind = slow.degInSign - fast.degInSign;
  if (Math.abs(behind) > pairOrb(fast.id, slow.id)) return null;
  return behind > -1
    ? { type: "ithasala", exact: Math.abs(behind) <= 1, fast: fast.id }
    : { type: "ishrafa", exact: false, fast: fast.id };
}

/** All supported yogas between two significators */
export function yogasBetween(
  bodies: YogaBody[],
  aId: PlanetId,
  bId: PlanetId
): Omit<TajikaYoga, "houses">[] {
  const seven = bodies.filter((p) => DEEPTAMSA[p.id] !== undefined);
  const a = seven.find((p) => p.id === aId)!;
  const b = seven.find((p) => p.id === bId)!;
  const others = seven.filter((p) => p.id !== aId && p.id !== bId);
  const planets: [PlanetId, PlanetId] = [aId, bId];
  const out: Omit<TajikaYoga, "houses">[] = [];

  if (tajikaAspect(a.sign, b.sign)) {
    const link = ithasalaBetween(a, b);
    if (!link) return out;
    out.push({ type: link.type, planets, exact: link.exact });
    if (link.type !== "ithasala") return out;

    // Manau: Mars or Saturn strikes the swifter planet by an inimical
    // aspect (or conjunction) within the malefic's own orb
    const fast = link.fast === a.id ? a : b;
    for (const m of others) {
      if (m.id !== "Mars" && m.id !== "Saturn") continue;
      if (
        [1, 4, 7, 10].includes(houseFrom(m.sign, fast.sign)) &&
        Math.abs(m.degInSign - fast.degInSign) <= DEEPTAMSA[m.id]!
      ) {
        out.push({ type: "manau", planets, via: m.id });
      }
    }
    // Kamboola: the Moon also joins one or both significators
    if (aId !== "Moon" && bId !== "Moon") {
      const moon = seven.find((p) => p.id === "Moon")!;
      if ([a, b].some((x) => ithasalaBetween(moon, x)?.type === "ithasala")) {
        out.push({ type: "kamboola", planets, via: "Moon" });
      }
    }
    return out;
  }

  // No mutual aspect: a third planet may carry the light across
  const lowDeg = Math.min(a.degInSign, b.degInSign);
  const highDeg = Math.max(a.degInSign, b.degInSign);
  for (const c of others) {
    if (c.speed < 0) continue;
    if (!tajikaAspect(c.sign, a.sign) || !tajikaAspect(c.sign, b.sign)) continue;
    if (!withinOrb(c, a) || !withinOrb(c, b)) continue;
    const speed = Math.abs(c.speed);
    const sa = Math.abs(a.speed);
    const sb = Math.abs(b.speed);
    if (speed > Math.max(sa, sb) && c.degInSign >= lowDeg && c.degInSign <= highDeg) {
      out.push({ type: "nakta", planets, via: c.id });
    } else if (speed < Math.min(sa, sb)) {
      out.push({ type: "yamaya", planets, via: c.id });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Sahams
// ---------------------------------------------------------------------------

export type SahamKey = "punya" | "vidya" | "vivaha" | "karma" | "putra" | "roga";

export interface Saham {
  key: SahamKey;
  longitude: number;
  sign: number;
  degInSign: number;
  house: number;
  lord: PlanetId;
  /** house of the saham lord in the annual chart */
  lordHouse: number;
}

/**
 * a − b + c. One sign is added when c does not lie on the zodiacal arc from
 * b to a (Hayanaratna 4.2).
 */
export function sahamPoint(a: number, b: number, c: number): number {
  const between = norm360(c - b) <= norm360(a - b);
  return norm360(a - b + c + (between ? 0 : 30));
}

/** Saham longitudes from annual positions (Samjnatantra formulae) */
export function sahamLongitudes(
  lon: Partial<Record<PlanetId, number>>,
  lagna: number,
  isDay: boolean
): Record<SahamKey, number> {
  const rev = (a: number, b: number) =>
    isDay ? sahamPoint(a, b, lagna) : sahamPoint(b, a, lagna);
  return {
    punya: rev(lon.Moon!, lon.Sun!),
    vidya: rev(lon.Sun!, lon.Moon!),
    vivaha: sahamPoint(lon.Venus!, lon.Saturn!, lagna), // same day and night
    karma: rev(lon.Mars!, lon.Mercury!),
    putra: sahamPoint(lon.Jupiter!, lon.Moon!, lagna), // same day and night
    roga: sahamPoint(lagna, lon.Moon!, lagna), // same day and night
  };
}

// ---------------------------------------------------------------------------
// Mudda dasha
// ---------------------------------------------------------------------------

export interface MuddaPeriod {
  lord: PlanetId;
  /** UTC ms */
  start: number;
  end: number;
}

const MUDDA_ORDER: PlanetId[] = [
  "Sun", "Moon", "Mars", "Rahu", "Jupiter", "Saturn", "Mercury", "Ketu", "Venus",
];

/**
 * Vimshottari compressed into one solar year. The first lord is counted from
 * the birth nakshatra plus completed years; it gets the untraversed share of
 * that nakshatra, and the rest of its period closes the year.
 */
export function muddaDasha(
  natalMoonLon: number,
  completedYears: number,
  start: number,
  end: number
): MuddaPeriod[] {
  const nak = nakshatraOf(natalMoonLon) + 1;
  const first = (((nak + completedYears - 2) % 9) + 8) % 9; // remainder 1 → Sun
  const balance = 1 - nakshatraFraction(natalMoonLon);
  const parts = Array.from({ length: 10 }, (_, i) => {
    const lord = MUDDA_ORDER[(first + i) % 9];
    const share = DASHA_YEARS[lord] / 120;
    return { lord, share: i === 0 ? share * balance : i === 9 ? share * (1 - balance) : share };
  }).filter((p) => p.share > 1e-9);

  let done = 0;
  let from = start;
  return parts.map((p, i) => {
    done += p.share;
    const to = i === parts.length - 1 ? end : Math.round(start + done * (end - start));
    const period = { lord: p.lord, start: from, end: to };
    from = to;
    return period;
  });
}

// ---------------------------------------------------------------------------
// Assembly
// ---------------------------------------------------------------------------

export const LIFE_HOUSES = [1, 2, 4, 5, 7, 9, 10, 11] as const;

export type AreaFactor =
  | "yearLordHere" // the year lord sits in the house
  | "yearLordRules"
  | "munthaHere"
  | "lordGoodHouse" // lord in a kendra, trikona or the 11th
  | "lordHardHouse" // lord in 6, 8 or 12
  | "lordStrong" // exalted / own sign, or full pancha-vargiya bala
  | "lordWeak" // debilitated, or little bala
  | "lordCombust"
  | "lordIthasala" // applying yoga with the lagna lord
  | "lordIshrafa";

export interface AreaSummary {
  house: number;
  sign: number;
  lord: PlanetId;
  lordHouse: number;
  occupants: PlanetId[];
  supports: AreaFactor[];
  strains: AreaFactor[];
}

export interface PlanetCondition {
  planet: PlanetId;
  house: number;
  sign: number;
  dignity: Dignity;
  combust: boolean;
  retrograde: boolean;
  bala: PanchaVargiyaBala;
}

export interface Varshaphal {
  year: number;
  completedYears: number;
  /** solar return that opens the year, UTC ms */
  start: number;
  /** next solar return */
  end: number;
  where: Where;
  isDay: boolean;
  lagna: { longitude: number; sign: number; degInSign: number };
  planets: PlanetPosition[];
  chart: VargaChart;
  muntha: { sign: number; house: number; lord: PlanetId; lordCondition: PlanetCondition };
  officeBearers: OfficeBearer[];
  yearLord: PlanetCondition & { reason: YearLordReason };
  yogas: TajikaYoga[];
  sahams: Saham[];
  mudda: MuddaPeriod[];
  areas: AreaSummary[];
}

function annualPlanets(utcMs: number, lagnaSign: number): PlanetPosition[] {
  const sun = tropicalLongitude("Sun", utcMs);
  return PLANETS.map((id) => {
    const longitude = siderealLongitude(id, utcMs);
    const tropical = tropicalLongitude(id, utcMs);
    const speed = planetSpeed(id, utcMs);
    const node = id === "Rahu" || id === "Ketu";
    let orb = COMBUSTION_ORB[id];
    if (speed < 0 && id === "Mercury") orb = 12;
    if (speed < 0 && id === "Venus") orb = 8;
    const sign = Math.floor(longitude / 30) % 12;
    return {
      id,
      longitude,
      tropicalLongitude: tropical,
      sign,
      degInSign: longitude % 30,
      nakshatra: nakshatraOf(longitude),
      pada: padaOf(longitude),
      speed,
      retrograde: node || speed < 0,
      combust: orb !== undefined && Math.abs(angleDiff(tropical, sun)) <= orb,
      house: houseFrom(lagnaSign, sign),
      dignity: dignityOf(id, longitude),
    };
  });
}

/** Is the Sun's upper limb above the horizon? Holds at polar latitudes too. */
function sunIsUp(utcMs: number, where: Where): boolean {
  const date = new Date(utcMs);
  const observer = new Observer(where.latitude, where.longitude, 0);
  const eq = Equator(Body.Sun, date, observer, true, true);
  return Horizon(date, observer, eq.ra, eq.dec).altitude > -0.833;
}

export function varshaphal(kundli: Kundli, year: number, where?: Where): Varshaphal {
  const first = birthYear(kundli);
  if (!Number.isInteger(year)) throw new RangeError(`Invalid year: ${year}`);
  if (year < first) throw new RangeError(`Year ${year} is before the birth year ${first}`);
  const completedYears = year - first;
  const place = where ?? { latitude: kundli.birth.latitude, longitude: kundli.birth.longitude };

  const start = completedYears === 0 ? kundli.utcMs : solarReturnMs(kundli, completedYears);
  const end = solarReturnMs(kundli, completedYears + 1);

  const lagnaLon = ascendantSidereal(start, place.latitude, place.longitude);
  const lagnaSign = Math.floor(lagnaLon / 30) % 12;
  const planets = annualPlanets(start, lagnaSign);
  const at = (id: PlanetId) => planets.find((p) => p.id === id)!;
  const isDay = sunIsUp(start, place);

  const balas = new Map(SAPTA_GRAHAS.map((id) => [id, panchaVargiya(id, planets)]));
  const condition = (id: PlanetId): PlanetCondition => {
    const p = at(id);
    return {
      planet: id,
      house: p.house,
      sign: p.sign,
      dignity: p.dignity,
      combust: p.combust,
      retrograde: p.retrograde,
      bala: balas.get(id)!,
    };
  };

  const munthaSign = (kundli.lagna.sign + completedYears) % 12;
  const munthaLord = SIGN_LORDS[munthaSign];

  const offices: [Office, PlanetId][] = [
    ["muntha", munthaLord],
    ["annualLagna", SIGN_LORDS[lagnaSign]],
    ["triRashi", (isDay ? TRIRASI_DAY : TRIRASI_NIGHT)[lagnaSign]],
    ["dayNight", SIGN_LORDS[at(isDay ? "Sun" : "Moon").sign]],
    ["natalLagna", SIGN_LORDS[kundli.lagna.sign]],
  ];
  const officeBearers: OfficeBearer[] = offices.map(([office, planet]) => ({
    office,
    planet,
    bala: balas.get(planet)!,
    aspect: tajikaAspect(at(planet).sign, lagnaSign),
  }));

  const chosen = chooseBearer(officeBearers);
  let lordId = chosen ?? munthaLord;
  let reason: YearLordReason = chosen ? "strongest" : "noneAspect";
  if (chosen === "Moon") {
    const moon = at("Moon");
    const partner = SAPTA_GRAHAS.filter(
      (id) => id !== "Moon" && ithasalaBetween(moon, at(id))?.type === "ithasala"
    ).sort(
      (a, b) =>
        Math.abs(at(a).degInSign - moon.degInSign) - Math.abs(at(b).degInSign - moon.degInSign)
    )[0];
    lordId = partner ?? SIGN_LORDS[moon.sign];
    reason = partner ? "moonIthasala" : "moonSignLord";
  }

  // Yogas: lagna lord with the lord of every other house
  const lagnaLord = SIGN_LORDS[lagnaSign];
  const matters = new Map<PlanetId, number[]>();
  for (let house = 2; house <= 12; house++) {
    const lord = SIGN_LORDS[(lagnaSign + house - 1) % 12];
    if (lord !== lagnaLord) matters.set(lord, [...(matters.get(lord) ?? []), house]);
  }
  const yogas: TajikaYoga[] = [...matters].flatMap(([lord, houses]) =>
    yogasBetween(planets, lagnaLord, lord).map((y) => ({ ...y, houses }))
  );

  const lons = Object.fromEntries(planets.map((p) => [p.id, p.longitude]));
  const sahams: Saham[] = Object.entries(sahamLongitudes(lons, lagnaLon, isDay)).map(
    ([key, longitude]) => {
      const sign = Math.floor(longitude / 30) % 12;
      const lord = SIGN_LORDS[sign];
      return {
        key: key as SahamKey,
        longitude,
        sign,
        degInSign: longitude % 30,
        house: houseFrom(lagnaSign, sign),
        lord,
        lordHouse: at(lord).house,
      };
    }
  );

  const areas: AreaSummary[] = LIFE_HOUSES.map((house) => {
    const sign = (lagnaSign + house - 1) % 12;
    const lord = SIGN_LORDS[sign];
    const c = condition(lord);
    const occupants = planets.filter((p) => p.house === house).map((p) => p.id);
    const supports: AreaFactor[] = [];
    const strains: AreaFactor[] = [];
    if (occupants.includes(lordId)) supports.push("yearLordHere");
    if (lord === lordId) supports.push("yearLordRules");
    if (sign === munthaSign) supports.push("munthaHere");
    if ([1, 4, 5, 7, 9, 10, 11].includes(c.house)) supports.push("lordGoodHouse");
    if ([6, 8, 12].includes(c.house)) strains.push("lordHardHouse");
    const dignified = ["exalted", "moolatrikona", "own"].includes(c.dignity);
    // Dignity and bala can disagree (debilitated, yet full bala): then neither
    const good = dignified || c.bala.grade === "full";
    const poor = c.dignity === "debilitated" || c.bala.grade === "weak";
    if (good && !poor) supports.push("lordStrong");
    if (poor && !good) strains.push("lordWeak");
    if (c.combust) strains.push("lordCombust");
    const links = yogas.filter((y) => y.houses.includes(house));
    if (links.some((y) => y.type === "ithasala")) supports.push("lordIthasala");
    if (links.some((y) => y.type === "ishrafa")) strains.push("lordIshrafa");
    return { house, sign, lord, lordHouse: c.house, occupants, supports, strains };
  });

  const natalMoon = kundli.planets.find((p) => p.id === "Moon")!.longitude;

  return {
    year,
    completedYears,
    start,
    end,
    where: place,
    isDay,
    lagna: { longitude: lagnaLon, sign: lagnaSign, degInSign: lagnaLon % 30 },
    planets,
    chart: [
      ...planets.map((p) => ({ planet: p.id, sign: p.sign })),
      { planet: "Lagna" as const, sign: lagnaSign },
    ],
    muntha: {
      sign: munthaSign,
      house: houseFrom(lagnaSign, munthaSign),
      lord: munthaLord,
      lordCondition: condition(munthaLord),
    },
    officeBearers,
    yearLord: { ...condition(lordId), reason },
    yogas,
    sahams,
    mudda: muddaDasha(natalMoon, completedYears, start, end),
    areas,
  };
}

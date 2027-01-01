// Shadbala (six-fold planetary strength) and Bhava bala, after Parashara (BPHS)
// as worked in B.V. Raman, "Graha and Bhava Balas". All values are in
// shashtiamsas (virupas); 60 make one rupa.
//
// Where texts differ, this file follows Raman unless a comment says otherwise.

import { Body, HourAngle, Observer, SiderealTime } from "astronomy-engine";
import type { Kundli, PlanetId } from "./types";
import {
  DEG,
  ENEMIES,
  EXALTATION,
  FRIENDS,
  MOOLATRIKONA,
  SIGN_LORDS,
  angleDiff,
  norm360,
} from "./constants";
import { centuriesFromJ2000, trueAyanamsa, trueObliquity } from "./ayanamsa";
import { riseSetAfter, sunriseSunsetOnDate } from "./ephemeris";
import { vargaSign, type VargaKey } from "./vargas";

export type Graha = "Sun" | "Moon" | "Mars" | "Mercury" | "Jupiter" | "Venus" | "Saturn";

const GRAHAS: Graha[] = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"];

/** Everything the arithmetic needs, so a published chart can be fed in as printed */
export interface ShadbalaInput {
  /** Sidereal true longitudes */
  sidereal: Record<Graha, number>;
  /** Tropical (sayana) longitudes, for declination */
  tropical: Record<Graha, number>;
  /**
   * Sidereal mean longitudes for cheshta bala: Sun (also that of Mercury and
   * Venus), Mars, Jupiter, Saturn; for Mercury and Venus the entry is the
   * seeghrocca (mean heliocentric longitude).
   */
  mean: Record<Exclude<Graha, "Moon">, number>;
  /** Sidereal ascendant and midheaven */
  ascendant: number;
  midheaven: number;
  /** Local apparent time as degrees from midnight, 0–360 (noon = 180) */
  apparentTimeDeg: number;
  isDay: boolean;
  /** Which third of the day or night, 0–2 */
  third: 0 | 1 | 2;
  yearLord: Graha;
  monthLord: Graha;
  weekdayLord: Graha;
  horaLord: Graha;
  /** True when there was no sunrise or sunset and 6h/18h apparent time was used */
  approximateDayTimes?: boolean;
}

export interface SthanaBala {
  uccha: number;
  saptavargaja: number;
  ojayugma: number;
  kendradi: number;
  drekkana: number;
  total: number;
}

export interface KalaBala {
  nathonnatha: number;
  paksha: number;
  tribhaga: number;
  abda: number;
  masa: number;
  vara: number;
  hora: number;
  ayana: number;
  /** Planetary war: positive for the winner, negative for the loser */
  yuddha: number;
  total: number;
}

export interface PlanetShadbala {
  planet: Graha;
  sthana: SthanaBala;
  dig: number;
  kala: KalaBala;
  cheshta: number;
  naisargika: number;
  drik: number;
  /** Shashtiamsas */
  total: number;
  rupas: number;
  requiredRupas: number;
  /** rupas / requiredRupas */
  ratio: number;
  /** 1 = highest ratio */
  rank: number;
}

export interface Shadbala {
  /** Sun to Saturn, in that order */
  planets: PlanetShadbala[];
  /** Highest and lowest ratio to the required minimum */
  strongest: Graha;
  weakest: Graha;
  approximateDayTimes: boolean;
}

export interface BhavaBala {
  house: number;
  /** Sidereal mid-point of the Sripathi house */
  madhya: number;
  lord: Graha;
  adhipati: number;
  dig: number;
  drishti: number;
  total: number;
  rupas: number;
  rank: number;
}

// BPHS ch. 27 minima. Raman prints 5 rupas for the Sun; BPHS and most software use 6.5.
export const REQUIRED_RUPAS: Record<Graha, number> = {
  Sun: 6.5,
  Moon: 6,
  Mars: 5,
  Mercury: 7,
  Jupiter: 6.5,
  Venus: 5.5,
  Saturn: 5,
};

/** Natural strength: sevenths of a rupa, Saturn weakest to Sun strongest */
export const NAISARGIKA: Record<Graha, number> = {
  Saturn: (60 * 1) / 7,
  Mars: (60 * 2) / 7,
  Mercury: (60 * 3) / 7,
  Jupiter: (60 * 4) / 7,
  Venus: (60 * 5) / 7,
  Moon: (60 * 6) / 7,
  Sun: 60,
};

const signOf = (lon: number) => Math.floor(norm360(lon) / 30) % 12;

/** Unsigned separation, 0–180 */
const arc = (a: number, b: number) => Math.abs(angleDiff(a, b));

// ---------------------------------------------------------------- Sthana bala

function ucchaBala(planet: Graha, lon: number): number {
  const ex = EXALTATION[planet]!;
  return arc(lon, ex.sign * 30 + ex.deg + 180) / 3;
}

const SAPTA_VARGAS: VargaKey[] = ["D1", "D2", "D3", "D7", "D9", "D12", "D30"];
/** adhi satru, satru, sama, mitra, adhi mitra */
const COMPOUND_VALUE = [1.875, 3.75, 7.5, 15, 22.5];

/** Panchadha (compound) friendship value of `planet` towards `lord` */
function compoundValue(planet: Graha, lord: Graha, sidereal: Record<Graha, number>): number {
  const natural = FRIENDS[planet].includes(lord) ? 1 : ENEMIES[planet].includes(lord) ? -1 : 0;
  // temporary friends: 2nd, 3rd, 4th, 10th, 11th, 12th from the planet in the rasi chart
  const from = (signOf(sidereal[lord]) - signOf(sidereal[planet]) + 12) % 12;
  const temporary = [1, 2, 3, 9, 10, 11].includes(from) ? 1 : -1;
  return COMPOUND_VALUE[natural + temporary + 2];
}

function saptavargajaBala(planet: Graha, sidereal: Record<Graha, number>): number {
  const lon = norm360(sidereal[planet]);
  return SAPTA_VARGAS.reduce((sum, key) => {
    const sign = vargaSign(lon, key);
    // Moolatrikona (45) counts in the rasi chart only, within its BPHS degrees
    const mt = MOOLATRIKONA[planet]!;
    if (key === "D1" && sign === mt.sign && lon % 30 >= mt.from && lon % 30 <= mt.to) return sum + 45;
    const lord = SIGN_LORDS[sign] as Graha;
    return sum + (lord === planet ? 30 : compoundValue(planet, lord, sidereal));
  }, 0);
}

function ojayugmaBala(planet: Graha, lon: number): number {
  const wantsEven = planet === "Moon" || planet === "Venus";
  return [signOf(lon), vargaSign(lon, "D9")].reduce(
    (sum, sign) => sum + ((sign % 2 === 1) === wantsEven ? 15 : 0),
    0
  );
}

/** Kendra 60, panapara 30, apoklima 15, counted by sign as Parashara does */
function kendradiBala(lon: number, ascendant: number): number {
  const house = (signOf(lon) - signOf(ascendant) + 12) % 12;
  return [60, 30, 15][house % 3];
}

/** Male planets in the 1st decanate, neuter in the 2nd, female in the 3rd */
const DREKKANA_OF: Record<Graha, number> = {
  Sun: 0, Mars: 0, Jupiter: 0,
  Mercury: 1, Saturn: 1,
  Moon: 2, Venus: 2,
};

// ------------------------------------------------------------------- Dig bala

/** Angle at which each planet has no directional strength */
function powerlessPoint(planet: Graha, asc: number, mc: number): number {
  switch (planet) {
    case "Sun":
    case "Mars":
      return mc + 180;
    case "Jupiter":
    case "Mercury":
      return asc + 180;
    case "Moon":
    case "Venus":
      return mc;
    case "Saturn":
      return asc;
  }
}

// ------------------------------------------------------------------ Kala bala

const isWaxing = (s: Record<Graha, number>) => norm360(s.Moon - s.Sun) < 180;

/** Mercury turns malefic when malefics in its sign are not outnumbered by benefics */
function mercuryIsMalefic(s: Record<Graha, number>): boolean {
  const withMercury = (g: Graha) => signOf(s[g]) === signOf(s.Mercury);
  const bad = (["Sun", "Mars", "Saturn"] as Graha[]).filter(withMercury).length;
  const good = (["Jupiter", "Venus"] as Graha[]).filter(withMercury).length;
  return bad > 0 && bad >= good;
}

// The Moon is counted with the benefics in both fortnights (strong in the bright
// half, Raman's summary) and doubled; some software treats a waning Moon as malefic.
function pakshaBala(planet: Graha, s: Record<Graha, number>): number {
  const benefic = arc(s.Moon, s.Sun) / 3;
  if (planet === "Moon") return benefic * 2;
  if (planet === "Jupiter" || planet === "Venus") return benefic;
  if (planet === "Mercury" && !mercuryIsMalefic(s)) return benefic;
  return 60 - benefic;
}

const DAY_RULERS: Graha[] = ["Mercury", "Sun", "Saturn"];
const NIGHT_RULERS: Graha[] = ["Moon", "Venus", "Mars"];

/** Cumulative declination in minutes at every 15° from an equinox (Raman art. 73, max 24°) */
const KRANTI = [0, 362, 703, 1002, 1238, 1388, 1440];

/** Classical declination in degrees from the tropical longitude, north positive */
function kranti(tropical: number): number {
  const lon = norm360(tropical);
  let bhuja = lon % 180;
  if (bhuja > 90) bhuja = 180 - bhuja;
  const i = Math.min(5, Math.floor(bhuja / 15));
  const minutes = KRANTI[i] + ((bhuja - i * 15) / 15) * (KRANTI[i + 1] - KRANTI[i]);
  return (lon < 180 ? minutes : -minutes) / 60;
}

// Ayana bala: north declination helps Sun, Mars, Jupiter, Venus; south helps Moon
// and Saturn; either helps Mercury. The Sun's is doubled (Raman art. 75).
function ayanaBala(planet: Graha, tropical: number): number {
  let k = kranti(tropical);
  if (planet === "Moon" || planet === "Saturn") k = -k;
  if (planet === "Mercury") k = Math.abs(k);
  const value = ((24 + k) / 48) * 60;
  return planet === "Sun" ? value * 2 : value;
}

// --------------------------------------------------------------- Cheshta bala

// Cheshta from mean longitudes (seeghrocca minus the average of mean and true),
// the classical method, not from daily speed. The Sun and Moon get none here:
// their motional strength is already counted as ayana and paksha bala.
function cheshtaBala(planet: Graha, input: ShadbalaInput): number {
  if (planet === "Sun" || planet === "Moon") return 0;
  const inferior = planet === "Mercury" || planet === "Venus";
  const mean = inferior ? input.mean.Sun : input.mean[planet];
  const seeghrocca = inferior ? input.mean[planet] : input.mean.Sun;
  const average = input.sidereal[planet] + angleDiff(mean, input.sidereal[planet]) / 2;
  return arc(seeghrocca, average) / 3;
}

// ------------------------------------------------------------------ Drik bala

/** Sripathi's aspect value for the angle from the aspecting planet to the aspected point */
function drishti(from: Graha, fromLon: number, toLon: number): number {
  const d = norm360(toLon - fromLon);
  let v = 0;
  if (d >= 30 && d < 60) v = (d - 30) / 2;
  else if (d >= 60 && d < 90) v = d - 60 + 15;
  else if (d >= 90 && d < 120) v = (120 - d) / 2 + 30;
  else if (d >= 120 && d < 150) v = 150 - d;
  else if (d >= 150 && d < 180) v = (d - 150) * 2;
  else if (d >= 180 && d < 300) v = (300 - d) / 2;

  const within = (lo: number) => d >= lo && d < lo + 30;
  if (from === "Mars" && (within(90) || within(210))) v += 15;
  if (from === "Jupiter" && (within(120) || within(240))) v += 30;
  if (from === "Saturn" && (within(60) || within(270))) v += 45;
  return v;
}

function aspectSign(planet: Graha, s: Record<Graha, number>): 1 | -1 {
  if (planet === "Jupiter" || planet === "Venus") return 1;
  if (planet === "Moon") return isWaxing(s) ? 1 : -1;
  if (planet === "Mercury") return mercuryIsMalefic(s) ? -1 : 1;
  return -1;
}

function drikBala(planet: Graha, s: Record<Graha, number>): number {
  return (
    GRAHAS.filter((g) => g !== planet).reduce(
      (sum, g) => sum + aspectSign(g, s) * drishti(g, s[g], s[planet]),
      0
    ) / 4
  );
}

// ---------------------------------------------------------------------- Yuddha

/** Disc diameters in seconds of arc (Raman art. 77) */
const DISC: Partial<Record<Graha, number>> = {
  Mars: 9.4,
  Mercury: 6.6,
  Jupiter: 190.4,
  Venus: 16.6,
  Saturn: 158,
};

// Planets within one degree are at war; the one with the lesser longitude wins.
function applyYuddha(planets: PlanetShadbala[], s: Record<Graha, number>): void {
  const strength = (p: PlanetShadbala) =>
    p.sthana.total + p.dig + p.kala.total - p.kala.ayana - p.kala.yuddha;
  const fighters = planets.filter((p) => DISC[p.planet] !== undefined);
  for (let i = 0; i < fighters.length; i++) {
    for (let j = i + 1; j < fighters.length; j++) {
      const a = fighters[i];
      const b = fighters[j];
      if (arc(s[a.planet], s[b.planet]) >= 1) continue;
      const value =
        Math.abs(strength(a) - strength(b)) / Math.abs(DISC[a.planet]! - DISC[b.planet]!);
      const aWins = angleDiff(s[a.planet], s[b.planet]) < 0;
      a.kala.yuddha += aWins ? value : -value;
      b.kala.yuddha += aWins ? -value : value;
    }
  }
}

// -------------------------------------------------------------------- Assembly

/** Ranks in place, 1 = largest */
function rankBy<T extends { rank: number }>(items: T[], value: (x: T) => number): T[] {
  const sorted = [...items].sort((a, b) => value(b) - value(a));
  sorted.forEach((x, i) => (x.rank = i + 1));
  return sorted;
}

export function shadbalaFromInputs(input: ShadbalaInput): Shadbala {
  const { sidereal: s, tropical, ascendant, midheaven } = input;
  const t = input.apparentTimeDeg;
  const fromMidnight = (t > 180 ? 360 - t : t) / 3; // 0 at midnight, 60 at noon

  const planets: PlanetShadbala[] = GRAHAS.map((planet) => {
    const lon = norm360(s[planet]);
    const sthana: SthanaBala = {
      uccha: ucchaBala(planet, lon),
      saptavargaja: saptavargajaBala(planet, s),
      ojayugma: ojayugmaBala(planet, lon),
      kendradi: kendradiBala(lon, ascendant),
      drekkana: Math.floor((lon % 30) / 10) === DREKKANA_OF[planet] ? 15 : 0,
      total: 0,
    };
    sthana.total =
      sthana.uccha + sthana.saptavargaja + sthana.ojayugma + sthana.kendradi + sthana.drekkana;

    const ruler = (input.isDay ? DAY_RULERS : NIGHT_RULERS)[input.third];
    const kala: KalaBala = {
      nathonnatha:
        planet === "Mercury"
          ? 60
          : planet === "Sun" || planet === "Jupiter" || planet === "Venus"
            ? fromMidnight
            : 60 - fromMidnight,
      paksha: pakshaBala(planet, s),
      tribhaga: planet === "Jupiter" || planet === ruler ? 60 : 0,
      abda: planet === input.yearLord ? 15 : 0,
      masa: planet === input.monthLord ? 30 : 0,
      vara: planet === input.weekdayLord ? 45 : 0,
      hora: planet === input.horaLord ? 60 : 0,
      ayana: ayanaBala(planet, tropical[planet]),
      yuddha: 0,
      total: 0,
    };
    kala.total =
      kala.nathonnatha + kala.paksha + kala.tribhaga + kala.abda +
      kala.masa + kala.vara + kala.hora + kala.ayana;

    return {
      planet,
      sthana,
      dig: arc(lon, powerlessPoint(planet, ascendant, midheaven)) / 3,
      kala,
      cheshta: cheshtaBala(planet, input),
      naisargika: NAISARGIKA[planet],
      drik: drikBala(planet, s),
      total: 0,
      rupas: 0,
      requiredRupas: REQUIRED_RUPAS[planet],
      ratio: 0,
      rank: 0,
    };
  });

  applyYuddha(planets, s);

  for (const p of planets) {
    p.kala.total += p.kala.yuddha;
    p.total = p.sthana.total + p.dig + p.kala.total + p.cheshta + p.naisargika + p.drik;
    p.rupas = p.total / 60;
    p.ratio = p.rupas / p.requiredRupas;
  }
  const sorted = rankBy(planets, (p) => p.ratio);

  return {
    planets,
    strongest: sorted[0].planet,
    weakest: sorted[sorted.length - 1].planet,
    approximateDayTimes: input.approximateDayTimes ?? false,
  };
}

// ------------------------------------------------------------ Chart to inputs

/** Sidereal midheaven: the ecliptic degree on the meridian (same conventions as the ascendant) */
export function midheavenSidereal(utcMs: number, longitude: number): number {
  const ramc = norm360(SiderealTime(new Date(utcMs)) * 15 + longitude) * DEG;
  const eps = trueObliquity(utcMs) * DEG;
  const tropical = Math.atan2(Math.sin(ramc), Math.cos(ramc) * Math.cos(eps)) / DEG;
  return norm360(tropical - trueAyanamsa(utcMs));
}

/** Tropical mean longitudes, mean equinox of date (Meeus table 31.A) */
function meanLongitudes(utcMs: number) {
  const T = centuriesFromJ2000(utcMs);
  return {
    Sun: norm360(100.466457 + 36000.7698278 * T + 180),
    Mercury: norm360(252.250906 + 149474.0722491 * T),
    Venus: norm360(181.979801 + 58519.2130302 * T),
    Mars: norm360(355.433 + 19141.6964471 * T),
    Jupiter: norm360(34.351519 + 3036.3027748 * T),
    Saturn: norm360(50.077444 + 1223.5110686 * T),
  };
}

const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Weekday lords, Sunday first */
const WEEKDAY_LORDS: Graha[] = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"];
/** Order of the horas: each is the next faster planet */
const HORA_CYCLE: Graha[] = ["Sun", "Venus", "Mercury", "Moon", "Saturn", "Jupiter", "Mars"];

/**
 * Time-of-day factors and the lords of year, month, weekday and hora. The day
 * runs sunrise to sunrise; with no sunrise (polar day or night) it is taken to
 * start at 6h apparent time and to last 12 hours.
 */
function timeFactors(kundli: Kundli) {
  const { utcMs } = kundli;
  const { latitude, longitude, localDateTime } = kundli.birth;

  const hourAngle = HourAngle(Body.Sun, new Date(utcMs), new Observer(latitude, longitude, 0));
  const apparentHours = (hourAngle + 12) % 24;

  const [y, m, d] = localDateTime.slice(0, 10).split("-").map(Number);
  let day = Date.UTC(y, m - 1, d);
  const riseOn = (ms: number) => {
    const date = new Date(ms);
    return sunriseSunsetOnDate(
      date.getUTCFullYear(),
      date.getUTCMonth() + 1,
      date.getUTCDate(),
      latitude,
      longitude
    ).sunrise;
  };
  let rise = riseOn(day);
  if (rise !== undefined && utcMs < rise) {
    day -= DAY_MS;
    rise = riseOn(day);
  }
  let set = rise === undefined ? undefined : riseSetAfter("Sun", -1, rise, latitude, longitude);
  let nextRise = set === undefined ? undefined : riseSetAfter("Sun", 1, set, latitude, longitude);

  let approximate = false;
  if (
    rise === undefined || set === undefined || nextRise === undefined ||
    utcMs < rise || utcMs >= nextRise
  ) {
    approximate = true;
    rise = utcMs - ((apparentHours + 18) % 24) * HOUR_MS;
    set = rise + 12 * HOUR_MS;
    nextRise = rise + DAY_MS;
    // the civil date on which that assumed sunrise fell
    const solar = new Date(rise + (longitude / 15) * HOUR_MS);
    day = Date.UTC(solar.getUTCFullYear(), solar.getUTCMonth(), solar.getUTCDate());
  }

  const isDay = utcMs < set;
  const part = isDay ? (utcMs - rise) / (set - rise) : (utcMs - set) / (nextRise - set);
  const third = Math.max(0, Math.min(2, Math.floor(part * 3))) as 0 | 1 | 2;

  // Ahargana as Raman counts it: 16 October 1918 is day 33405, day 1 a Wednesday.
  // Years are 360 days and months 30, each named after its first weekday.
  const ahargana = Math.round((day - Date.UTC(1918, 9, 16)) / DAY_MS) + 33405;
  const mod = (x: number, n: number) => ((x % n) + n) % n;
  const lordFrom = (count: number) => WEEKDAY_LORDS[mod(3 + count - 1, 7)];

  const weekdayLord = WEEKDAY_LORDS[new Date(day).getUTCDay()];
  const hora = Math.max(0, Math.min(23, Math.floor((utcMs - rise) / HOUR_MS)));

  return {
    apparentTimeDeg: apparentHours * 15,
    isDay,
    third,
    yearLord: lordFrom(Math.floor(ahargana / 360) * 3 + 1),
    monthLord: lordFrom(Math.floor(ahargana / 30) * 2 + 1),
    weekdayLord,
    horaLord: HORA_CYCLE[(HORA_CYCLE.indexOf(weekdayLord) + hora) % 7],
    approximateDayTimes: approximate,
  };
}

export function shadbalaInput(kundli: Kundli): ShadbalaInput {
  const { utcMs } = kundli;
  const pick = (key: "longitude" | "tropicalLongitude") =>
    Object.fromEntries(
      GRAHAS.map((g) => [g, kundli.planets.find((p) => p.id === (g as PlanetId))![key]])
    ) as Record<Graha, number>;
  const ayanamsa = trueAyanamsa(utcMs);
  const mean = meanLongitudes(utcMs);
  for (const key of Object.keys(mean) as (keyof typeof mean)[]) {
    mean[key] = norm360(mean[key] - ayanamsa);
  }
  return {
    sidereal: pick("longitude"),
    tropical: pick("tropicalLongitude"),
    mean,
    ascendant: kundli.lagna.longitude,
    midheaven: midheavenSidereal(utcMs, kundli.birth.longitude),
    ...timeFactors(kundli),
  };
}

export function shadbala(kundli: Kundli): Shadbala {
  return shadbalaFromInputs(shadbalaInput(kundli));
}

// ----------------------------------------------------------------- Bhava bala

/** Sripathi house mid-points: each quadrant between the angles cut in three */
function bhavaMadhyas(asc: number, mc: number): number[] {
  const angles = [asc, mc + 180, asc + 180, mc, asc].map(norm360);
  const out: number[] = [];
  for (let q = 0; q < 4; q++) {
    const span = norm360(angles[q + 1] - angles[q]);
    for (let i = 0; i < 3; i++) out.push(norm360(angles[q] + (span * i) / 3));
  }
  return out;
}

/** The house (1–12) in which the sign of a mid-point has no directional strength */
function powerlessHouse(lon: number): number {
  const sign = signOf(lon);
  const firstHalf = norm360(lon) % 30 < 15;
  const human = [2, 5, 6, 10].includes(sign) || (sign === 8 && firstHalf);
  const water = sign === 3 || sign === 11 || (sign === 9 && !firstHalf);
  if (human) return 7;
  if (water) return 10;
  if (sign === 7) return 1; // Scorpio, the insect sign
  return 4; // quadruped signs
}

/**
 * House strength: lord's shadbala + the mid-point's sign-type dig bala + aspects.
 * Uses Sripathi (unequal) houses as Raman does, not the whole-sign houses of the
 * chart. Jupiter and Mercury aspects count in full and are always helpful; the
 * others count a quarter (Raman art. 132).
 */
export function bhavaBalaFromInputs(input: ShadbalaInput, result: Shadbala): BhavaBala[] {
  const s = input.sidereal;
  const houses = bhavaMadhyas(input.ascendant, input.midheaven).map((madhya, i) => {
    const house = i + 1;
    const lord = SIGN_LORDS[signOf(madhya)] as Graha;
    const adhipati = result.planets.find((p) => p.planet === lord)!.total;
    const gap = Math.abs(house - powerlessHouse(madhya));
    const dig = Math.min(gap, 12 - gap) * 10;
    const aspects = GRAHAS.reduce((sum, g) => {
      const value = drishti(g, s[g], madhya);
      if (g === "Jupiter" || g === "Mercury") return sum + value;
      return sum + (aspectSign(g, s) * value) / 4;
    }, 0);
    const total = adhipati + dig + aspects;
    return { house, madhya, lord, adhipati, dig, drishti: aspects, total, rupas: total / 60, rank: 0 };
  });
  rankBy(houses, (h) => h.total);
  return houses;
}

export function bhavaBala(kundli: Kundli): BhavaBala[] {
  const input = shadbalaInput(kundli);
  return bhavaBalaFromInputs(input, shadbalaFromInputs(input));
}

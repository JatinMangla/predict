// Reference figures are from B.V. Raman, "Graha and Bhava Balas" (1996 print):
// the Standard Horoscope, born 16 October 1918 at 14:26 IST, 13°N 77°35'E.

import { describe, it, expect } from "vitest";
import { computeKundli } from "./kundli";
import {
  NAISARGIKA,
  bhavaBala,
  bhavaBalaFromInputs,
  midheavenSidereal,
  shadbala,
  shadbalaFromInputs,
  shadbalaInput,
  type Graha,
  type ShadbalaInput,
} from "./shadbala";

const dm = (d: number, m = 0, s = 0) => d + m / 60 + s / 3600;
const G: Graha[] = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"];
const table = (v: number[]) => Object.fromEntries(G.map((g, i) => [g, v[i]])) as Record<Graha, number>;

// Raman's own longitudes (ayanamsa 21°16'), angles, mean longitudes and lords
const AYAN = dm(21, 16);
const LONGS = [dm(180, 54), dm(311, 17, 19), dm(229, 30, 34), dm(181, 31, 34), dm(84, 0, 49), dm(171, 9, 56), dm(124, 22, 41)];
const RAMAN: ShadbalaInput = {
  sidereal: table(LONGS),
  tropical: table(LONGS.map((l) => (l + AYAN) % 360)),
  mean: { Sun: 181.23, Mars: 266.34, Mercury: 174.49, Jupiter: 66.91, Venus: 158.35, Saturn: 111.23 },
  ascendant: dm(298, 27),
  midheaven: dm(216, 36),
  apparentTimeDeg: 215,
  isDay: true,
  third: 2,
  yearLord: "Saturn",
  monthLord: "Mercury",
  weekdayLord: "Mercury",
  horaLord: "Moon",
};

const BOOK = {
  uccha: [3.0, 32.75, 37.06, 54.5, 56.33, 1.95, 34.8],
  saptavargaja: [90, 48.75, 90, 135, 71.25, 116.25, 97.5],
  ojayugma: [30, 15, 15, 30, 15, 30, 15],
  kendradi: [60, 30, 30, 60, 15, 15, 30],
  drekkana: [15, 0, 0, 0, 0, 15, 0],
  sthana: [198, 126.5, 172.06, 279.5, 157.58, 178.2, 177.3],
  dig: [48.1, 31.56, 55.7, 21.09, 11.5, 15.15, 58.02],
  nathonnatha: [48.32, 11.68, 11.68, 60, 48.32, 48.32, 11.68],
  paksha: [16.54, 86.92, 16.54, 16.54, 43.46, 43.46, 16.54],
  ayana: [38.12, 43.44, 1.84, 41.25, 59.4, 23.75, 13.75],
  kala: [102.98, 202.04, 30.06, 192.79, 211.18, 115.53, 116.97],
  cheshta: [0, 0, 22.23, 2.3, 35.26, 5.95, 21.14],
  drik: [15.86, -21.73, 0.95, 15.64, -16.04, 18.47, 7.21],
  rupas: [7.08, 6.5, 4.97, 8.95, 7.23, 6.27, 6.49],
};

describe("Raman's Standard Horoscope, from his printed inputs", () => {
  const r = shadbalaFromInputs(RAMAN);
  const got: Record<keyof typeof BOOK, number[]> = {
    uccha: r.planets.map((p) => p.sthana.uccha),
    saptavargaja: r.planets.map((p) => p.sthana.saptavargaja),
    ojayugma: r.planets.map((p) => p.sthana.ojayugma),
    kendradi: r.planets.map((p) => p.sthana.kendradi),
    drekkana: r.planets.map((p) => p.sthana.drekkana),
    sthana: r.planets.map((p) => p.sthana.total),
    dig: r.planets.map((p) => p.dig),
    nathonnatha: r.planets.map((p) => p.kala.nathonnatha),
    paksha: r.planets.map((p) => p.kala.paksha),
    ayana: r.planets.map((p) => p.kala.ayana),
    kala: r.planets.map((p) => p.kala.total),
    cheshta: r.planets.map((p) => p.cheshta),
    drik: r.planets.map((p) => p.drik),
    rupas: r.planets.map((p) => p.rupas),
  };

  // The book rounds to one or two places at each step
  const tolerance: Partial<Record<keyof typeof BOOK, number>> = { rupas: 0.08, kala: 0.6, ayana: 0.6, drik: 0.6 };

  it("matches every component within rounding", () => {
    const misses: string[] = [];
    for (const key of Object.keys(BOOK) as (keyof typeof BOOK)[]) {
      G.forEach((g, i) => {
        const diff = got[key][i] - BOOK[key][i];
        if (Math.abs(diff) > (tolerance[key] ?? 0.2)) {
          misses.push(`${key} ${g}: got ${got[key][i].toFixed(2)}, book ${BOOK[key][i]}`);
        }
      });
    }
    expect(misses).toEqual([]);
  });

  it("names the same weakest planet as the book", () => {
    expect(r.weakest).toBe("Mars");
  });

  it("reproduces the bhava bala of the first three houses and Virgo's dig bala", () => {
    const houses = bhavaBalaFromInputs(RAMAN, r);
    expect(houses[0].madhya).toBeCloseTo(dm(298, 27), 2);
    expect(houses[1].madhya).toBeCloseTo(dm(331, 10), 1);
    const book = [
      { dig: 30, drishti: 54.18, total: 473.39 },
      { dig: 40, drishti: 36.44, total: 510.21 },
      { dig: 10, drishti: 58.99, total: 367.13 },
    ];
    book.forEach((h, i) => {
      expect(houses[i].dig).toBe(h.dig);
      expect(Math.abs(houses[i].drishti - h.drishti)).toBeLessThan(1.1);
      expect(Math.abs(houses[i].total - h.total)).toBeLessThan(5);
    });
    expect(houses[7].dig).toBe(10);
  });
});

const birth = (localDateTime: string, latitude: number, longitude: number) => ({
  name: "t",
  gender: "other" as const,
  localDateTime,
  timezone: "UTC",
  latitude,
  longitude,
  place: "t",
});

describe("the same birth computed from scratch (Lahiri)", () => {
  // 14:26 IST
  const k = computeKundli(birth("1918-10-16T08:56", 13, dm(77, 35)));

  it("finds the book's time factors and lords", () => {
    const i = shadbalaInput(k);
    expect(i.yearLord).toBe("Saturn");
    expect(i.monthLord).toBe("Mercury");
    expect(i.weekdayLord).toBe("Mercury");
    expect(i.horaLord).toBe("Moon");
    expect(i.isDay).toBe(true);
    expect(i.third).toBe(2);
    expect(Math.abs(i.apparentTimeDeg - 215)).toBeLessThan(1);
    expect(i.approximateDayTimes).toBe(false);
  });

  it("stays near the book on the parts that do not depend on sign boundaries", () => {
    // Lahiri is about 1.4° from Raman's ayanamsa, which carries the Sun into
    // Virgo and parts Mercury from it, so sign-based parts and totals differ
    shadbala(k).planets.forEach((p, i) => {
      expect(Math.abs(p.dig - BOOK.dig[i])).toBeLessThan(0.5);
      expect(Math.abs(p.kala.nathonnatha - BOOK.nathonnatha[i])).toBeLessThan(0.5);
      expect(Math.abs(p.kala.ayana - BOOK.ayana[i])).toBeLessThan(0.6);
      // Mercury's seeghrocca from modern elements is furthest from Raman's tables
      expect(Math.abs(p.cheshta - BOOK.cheshta[i])).toBeLessThan(5);
      expect(Math.abs(p.rupas - BOOK.rupas[i])).toBeLessThan(0.9);
    });
  });

  it("agrees with the book's midheaven", () => {
    const tropical = midheavenSidereal(k.utcMs, dm(77, 35)) + k.ayanamsa;
    expect(Math.abs(tropical - (dm(216, 36) + AYAN))).toBeLessThan(1);
  });
});

describe("invariants", () => {
  const withSidereal = (patch: Partial<Record<Graha, number>>) =>
    shadbalaFromInputs({ ...RAMAN, sidereal: { ...RAMAN.sidereal, ...patch } }).planets;

  it("has natural strength in sevenths of 60", () => {
    expect(G.map((g) => NAISARGIKA[g] * 7 / 60)).toEqual([7, 6, 2, 3, 4, 5, 1].map((n) => expect.closeTo(n, 9)));
  });

  it("gives uccha 60 at exact exaltation and 0 at debilitation", () => {
    const exalted = [10, 33, 298, 165, 95, 357, 200];
    G.forEach((g, i) => {
      expect(withSidereal({ [g]: exalted[i] })[i].sthana.uccha).toBeCloseTo(60, 9);
      expect(withSidereal({ [g]: (exalted[i] + 180) % 360 })[i].sthana.uccha).toBeCloseTo(0, 9);
    });
  });

  it("swings paksha bala between full and new moon", () => {
    const full = withSidereal({ Moon: RAMAN.sidereal.Sun + 180 });
    expect(full[1].kala.paksha).toBeCloseTo(120);
    expect(full[4].kala.paksha).toBeCloseTo(60);
    expect(full[6].kala.paksha).toBeCloseTo(0);
    const none = withSidereal({ Moon: RAMAN.sidereal.Sun });
    expect(none[1].kala.paksha).toBeCloseTo(0);
    expect(none[4].kala.paksha).toBeCloseTo(0);
    expect(none[6].kala.paksha).toBeCloseTo(60);
  });

  it("moves war strength from loser to winner", () => {
    const p = withSidereal({ Mars: 100, Venus: 100.5 });
    expect(p[2].kala.yuddha).toBeGreaterThan(0);
    expect(p[5].kala.yuddha).toBeCloseTo(-p[2].kala.yuddha);
  });

  it("stays in range for many births in both hemispheres, including polar ones", () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pad = (n: number) => String(n).padStart(2, "0");
    const births = Array.from({ length: 120 }, (_, n) =>
      birth(
        `${1900 + Math.floor(rnd() * 130)}-${pad(1 + Math.floor(rnd() * 12))}-${pad(1 + Math.floor(rnd() * 28))}T${pad(Math.floor(rnd() * 24))}:${pad(Math.floor(rnd() * 60))}`,
        n < 100 ? rnd() * 120 - 60 : (n % 2 ? 1 : -1) * (68 + rnd() * 21),
        rnd() * 360 - 180
      )
    );
    births.push(birth("2000-06-21T00:00", 78, 15), birth("2000-12-21T12:00", 78, 15), birth("2000-06-21T12:00", -90, 0));

    let spent = 0;
    for (const b of births) {
      const k = computeKundli(b);
      const start = performance.now();
      const r = shadbala(k);
      spent += performance.now() - start;
      const houses = bhavaBala(k);

      const ranges = (value: number, lo: number, hi: number) => {
        expect(value).toBeGreaterThanOrEqual(lo - 1e-9);
        expect(value).toBeLessThanOrEqual(hi + 1e-9);
      };
      for (const p of r.planets) {
        const s = p.sthana;
        const t = p.kala;
        ranges(s.uccha, 0, 60);
        ranges(s.saptavargaja, 13.125, 225);
        ranges(s.ojayugma, 0, 30);
        ranges(s.kendradi, 15, 60);
        ranges(s.drekkana, 0, 15);
        ranges(p.dig, 0, 60);
        ranges(t.nathonnatha, 0, 60);
        ranges(t.paksha, 0, p.planet === "Moon" ? 120 : 60);
        ranges(t.ayana, 0, p.planet === "Sun" ? 120 : 60);
        ranges(p.cheshta, 0, 60);
        ranges(p.drik, -90, 90);
        expect(s.total).toBeCloseTo(s.uccha + s.saptavargaja + s.ojayugma + s.kendradi + s.drekkana, 9);
        expect(t.total).toBeCloseTo(
          t.nathonnatha + t.paksha + t.tribhaga + t.abda + t.masa + t.vara + t.hora + t.ayana + t.yuddha,
          9
        );
        expect(p.total).toBeCloseTo(s.total + p.dig + t.total + p.cheshta + p.naisargika + p.drik, 9);
        expect(Number.isFinite(p.ratio)).toBe(true);
      }
      expect(r.planets.map((p) => p.rank).sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
      expect(houses).toHaveLength(12);
      expect(houses.every((h) => Number.isFinite(h.total))).toBe(true);
    }
    console.log(`shadbala: ${(spent / births.length).toFixed(2)} ms per chart over ${births.length}`);
  }, 60_000);
});

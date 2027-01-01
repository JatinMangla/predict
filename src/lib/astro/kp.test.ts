import { describe, expect, it } from "vitest";
import {
  KP_AREA_HOUSES,
  cuspalPromise,
  kpAyanamsa,
  kpChart,
  kpHouseOf,
  kpLords,
  kpSubTable,
  kpTrueAyanamsa,
  placidusCusps,
  rulingPlanets,
} from "./kp";
import { computeKundli } from "./kundli";
import { lahiriAyanamsa, trueObliquity } from "./ayanamsa";
import { ascendantSidereal } from "./ephemeris";
import { DEG, PLANETS, angleDiff, norm360 } from "./constants";
import type { BirthDetails } from "./types";
import { SiderealTime } from "astronomy-engine";

const birth = (over: Partial<BirthDetails> = {}): BirthDetails => ({
  name: "Test",
  gender: "other",
  localDateTime: "1995-08-15T14:30",
  timezone: "Asia/Kolkata",
  latitude: 28.6139,
  longitude: 77.209,
  place: "New Delhi",
  ...over,
});

/** degrees from sign index + d°m′s″ */
const dms = (sign: number, d: number, m: number, s = 0) => sign * 30 + d + m / 60 + s / 3600;

describe("KP ayanamsa", () => {
  it("is 22°21′50″ at 1900 (Swiss Ephemeris SIDM_KRISHNAMURTI)", () => {
    expect(kpAyanamsa(Date.UTC(1899, 11, 31, 12))).toBeCloseTo(dms(0, 22, 21, 50), 5);
  });
  it("sits about 6 arcminutes below Lahiri", () => {
    for (const year of [1900, 1950, 2000, 2027]) {
      const t = Date.UTC(year, 0, 1);
      const arcmin = (lahiriAyanamsa(t) - kpAyanamsa(t)) * 60;
      expect(arcmin).toBeGreaterThan(5.5);
      expect(arcmin).toBeLessThan(6.5);
    }
  });
});

describe("sub lords", () => {
  const table = kpSubTable();

  it("has 249 contiguous segments", () => {
    expect(table).toHaveLength(249);
    expect(table[0].from).toBe(0);
    expect(table[248].to).toBe(360);
    for (let i = 1; i < 249; i++) expect(table[i].from).toBe(table[i - 1].to);
  });

  // Rows of the published table: https://jyotishportal.com/KPResource/KP1-249.aspx
  // [no, sign 0–11, star lord, sub lord, from d m s, to d m s]
  const published: [number, number, string, string, number[], number[]][] = [
    [1, 0, "Ketu", "Ketu", [0, 0, 0], [0, 46, 40]],
    [2, 0, "Ketu", "Venus", [0, 46, 40], [3, 0, 0]],
    [9, 0, "Ketu", "Mercury", [11, 26, 40], [13, 20, 0]],
    [10, 0, "Venus", "Venus", [13, 20, 0], [15, 33, 20]],
    [22, 0, "Sun", "Rahu", [29, 13, 20], [30, 0, 0]],
    [23, 1, "Sun", "Rahu", [0, 0, 0], [1, 13, 20]],
    [29, 1, "Moon", "Moon", [10, 0, 0], [11, 6, 40]],
    [62, 2, "Jupiter", "Moon", [29, 26, 40], [30, 0, 0]],
    [63, 3, "Jupiter", "Moon", [0, 0, 0], [0, 33, 20]],
    [70, 3, "Saturn", "Sun", [10, 20, 0], [11, 0, 0]],
    [240, 11, "Saturn", "Jupiter", [14, 53, 20], [16, 40, 0]],
    [241, 11, "Mercury", "Mercury", [16, 40, 0], [18, 33, 20]],
    [249, 11, "Mercury", "Saturn", [27, 53, 20], [30, 0, 0]],
  ];
  it.each(published)("matches published horary %i", (no, sign, star, sub, from, to) => {
    const row = table[no - 1];
    expect(row.starLord).toBe(star);
    expect(row.subLord).toBe(sub);
    expect(row.from).toBeCloseTo(dms(sign, from[0], from[1], from[2]), 9);
    expect(row.to).toBeCloseTo(dms(sign, to[0], to[1], to[2]), 9);
  });

  it("nine subs of every nakshatra sum to 13°20′", () => {
    for (let n = 0; n < 27; n++) {
      const lo = (n * 40) / 3;
      const inside = table.filter((r) => r.from >= lo - 1e-9 && r.to <= lo + 40 / 3 + 1e-9);
      expect(inside.reduce((s, r) => s + r.to - r.from, 0)).toBeCloseTo(40 / 3, 9);
    }
  });

  it("lookup agrees with the table on and just inside every boundary", () => {
    for (const r of table) {
      for (const lon of [r.from, r.from + 1e-7, r.to - 1e-7]) {
        const l = kpLords(lon);
        expect([l.signLord, l.starLord, l.subLord]).toEqual([r.signLord, r.starLord, r.subLord]);
      }
      // a sub-sub sequence opens with the sub lord (except the tail of a split sub)
      const prev = table[(r.no + 247) % 249];
      if (prev.subLord !== r.subLord || prev.starLord !== r.starLord) {
        expect(kpLords(r.from).subSubLord).toBe(r.subLord);
      }
    }
  });

  it("sub-sub boundaries are exact", () => {
    // first sub (Ketu, 2800″) : its first part is 2800·7/120 = 163⅓″ of Ketu, then Venus
    const edge = 2800 * (7 / 120) / 3600;
    expect(kpLords(edge - 1e-7).subSubLord).toBe("Ketu");
    expect(kpLords(edge).subSubLord).toBe("Venus");
  });
});

describe("Placidus", () => {
  // Published values: R. van der Putten, Table of Arctic Houses (Placidus),
  // obliquity 23°26′20″, https://www.astro.com/swisseph/Table_Arctic_Placidus.pdf
  // [RAMC, latitude, cusp 11, cusp 12, asc, cusp 2, cusp 3]
  const eps = dms(0, 23, 26, 20);
  const rows: [number, number, number, number, number, number, number][] = [
    [0, 60, dms(1, 11, 57, 9), dms(3, 2, 12, 36), dms(4, 4, 33, 55), dms(4, 17, 1, 15), dms(5, 4, 3, 10)],
    [0, 62, dms(1, 13, 9, 41), dms(3, 5, 36, 41), dms(4, 6, 48, 0), dms(4, 18, 17, 2), dms(5, 4, 29, 45)],
    [1, 60, dms(1, 13, 14, 47), dms(3, 3, 5, 39), dms(4, 5, 11, 13), dms(4, 17, 43, 27), dms(5, 4, 54, 20)],
    [10, 60, dms(1, 24, 28, 44), dms(3, 10, 38, 33), dms(4, 10, 44, 26), dms(4, 24, 4, 5), dms(5, 12, 37, 43)],
  ];
  it.each(rows)("matches the published table at RAMC %i, latitude %i", (ramc, lat, ...expected) => {
    const c = placidusCusps(ramc, eps, lat)!;
    const got = [c[10], c[11], c[0], c[1], c[2]];
    got.forEach((v, i) => expect(Math.abs(angleDiff(v, expected[i])) * 3600).toBeLessThan(2));
    expect(c[9]).toBeCloseTo(norm360(Math.atan2(Math.sin(ramc * DEG), Math.cos(ramc * DEG) * Math.cos(eps * DEG)) / DEG), 9);
  });

  /** Independent check from the definition, via each cusp's own hour angle */
  it("cusps 11, 12, 2, 3 trisect their own semi-arcs, both hemispheres", () => {
    const e = 23.44;
    for (let lat = -66; lat <= 66; lat += 6) {
      for (let ramc = 0.5; ramc < 360; ramc += 17) {
        const c = placidusCusps(ramc, e, lat)!;
        const check = (lon: number, fraction: number, below: boolean) => {
          const ra = Math.atan2(Math.sin(lon * DEG) * Math.cos(e * DEG), Math.cos(lon * DEG)) / DEG;
          const dec = Math.asin(Math.sin(lon * DEG) * Math.sin(e * DEG));
          const day = Math.acos(-Math.tan(lat * DEG) * Math.tan(dec)) / DEG;
          // eastward distance from the upper (or lower) meridian
          const east = below ? angleDiff(ramc + 180, ra) : angleDiff(ra, ramc);
          expect(east).toBeCloseTo(fraction * (below ? 180 - day : day), 6);
        };
        check(c[10], 1 / 3, false);
        check(c[11], 2 / 3, false);
        check(c[1], 2 / 3, true);
        check(c[2], 1 / 3, true);
      }
    }
  });

  it("opposite cusps are 180° apart and cusps run in zodiacal order", () => {
    for (let lat = -66; lat <= 66; lat += 11) {
      for (let ramc = 0; ramc < 360; ramc += 7) {
        const c = placidusCusps(ramc, 23.44, lat)!;
        let total = 0;
        for (let i = 0; i < 12; i++) {
          expect(Math.abs(angleDiff(c[i], c[(i + 6) % 12]))).toBeCloseTo(180, 8);
          const span = norm360(c[(i + 1) % 12] - c[i]);
          expect(span).toBeGreaterThan(0);
          expect(span).toBeLessThan(180);
          total += span;
        }
        expect(total).toBeCloseTo(360, 8);
      }
    }
  });

  it("is undefined inside the polar circles", () => {
    expect(placidusCusps(10, 23.44, 66.57)).toBeNull();
    expect(placidusCusps(10, 23.44, -78)).toBeNull();
    expect(placidusCusps(10, 23.44, 90)).toBeNull();
  });
});

describe("kpChart", () => {
  const kundli = computeKundli(birth());
  const chart = kpChart(kundli);

  it("cusp 1 is the ascendant and cusp 10 the MC, on the KP ayanamsa", () => {
    if (!chart.available) throw new Error("unavailable");
    const { utcMs } = kundli;
    const lahiriAsc = ascendantSidereal(utcMs, 28.6139, 77.209);
    const shift = kundli.ayanamsa - kpTrueAyanamsa(utcMs);
    expect(chart.cusps[0].longitude).toBeCloseTo(norm360(lahiriAsc + shift), 8);
    const ramc = norm360(SiderealTime(new Date(utcMs)) * 15 + 77.209) * DEG;
    const mc = Math.atan2(Math.sin(ramc), Math.cos(ramc) * Math.cos(trueObliquity(utcMs) * DEG)) / DEG;
    expect(chart.cusps[9].longitude).toBeCloseTo(norm360(mc - kpTrueAyanamsa(utcMs)), 8);
  });

  it("significators are consistent both ways and nodes act as agents", () => {
    if (!chart.available) throw new Error("unavailable");
    const lons = chart.cusps.map((c) => c.longitude);
    for (const p of chart.planets) {
      expect(p.house).toBe(kpHouseOf(p.longitude, lons));
      const s = chart.significators[p.house - 1];
      expect(s.B).toContain(p.id);
    }
    for (const id of PLANETS) {
      for (const h of chart.planetSignifies[id].all) {
        const s = chart.significators[h - 1];
        expect([...s.A, ...s.B, ...s.C, ...s.D]).toContain(id);
      }
    }
    for (const node of chart.planets.filter((p) => p.id === "Rahu" || p.id === "Ketu")) {
      for (const s of chart.significators) {
        if (chart.cusps[s.house - 1].signLord === node.signLord) expect(s.D).toContain(node.id);
      }
    }
  });

  it("judges the sub lord of the primary cusp", () => {
    if (!chart.available) throw new Error("unavailable");
    for (const houses of Object.values(KP_AREA_HOUSES)) {
      const r = cuspalPromise(chart, houses)!;
      expect(r.subLord).toBe(chart.cusps[houses[0] - 1].subLord);
      expect(r.verdict).toBe(r.matched.length > 1 ? "promised" : r.matched.length ? "partly" : "not-shown");
    }
  });

  it("reports polar births as unavailable", () => {
    const polar = computeKundli(birth({ latitude: 69.65, longitude: 18.96, timezone: "Europe/Oslo" }));
    const c = kpChart(polar);
    expect(c.available).toBe(false);
    expect(cuspalPromise(c, [7, 2, 11])).toBeNull();
  });

  it("stays finite for many random births in both hemispheres", () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const pad = (n: number) => String(n).padStart(2, "0");
    for (let i = 0; i < 100; i++) {
      const utcMs = Date.UTC(1900, 0, 1) + rnd() * 130 * 365.25 * 86400000;
      const latitude = rnd() * 132 - 66;
      const longitude = rnd() * 360 - 180;
      const d = new Date(utcMs);
      const k = computeKundli(
        birth({
          timezone: "UTC",
          latitude,
          longitude,
          localDateTime: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
        })
      );
      const c = kpChart(k);
      if (!c.available) throw new Error("unavailable");
      for (const p of [...c.cusps, ...c.planets]) {
        expect(Number.isFinite(p.longitude) && Number.isFinite(p.degInSign)).toBe(true);
        expect(p.subSubLord).toBeDefined();
      }
    }
  }, 60000);
});

describe("ruling planets", () => {
  it("keeps the previous weekday until sunrise", () => {
    // 2027-01-01 is a Friday; Delhi sunrise is a little after 07:00 IST
    const ist = (h: number) => Date.UTC(2027, 0, 1, h - 5, -30);
    expect(rulingPlanets(ist(5), 28.6139, 77.209).dayLord).toBe("Jupiter");
    const noon = rulingPlanets(ist(12), 28.6139, 77.209);
    expect(noon.dayLord).toBe("Venus");
    expect(noon.moon.starLord).toBeDefined();
    expect(noon.lagna.subLord).toBeDefined();
  });
});

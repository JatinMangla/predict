import { describe, expect, it } from "vitest";
import { computeKundli } from "./kundli";
import { siderealLongitude } from "./ephemeris";
import { angleDiff, SIGN_LORDS } from "./constants";
import { vargaSign } from "./vargas";
import {
  drekkanaLord,
  HADDA,
  haddaLord,
  ithasalaBetween,
  muddaDasha,
  sahamPoint,
  solarReturnMs,
  tajikaAspect,
  varshaphal,
  varshaYearAt,
  yogasBetween,
  type YogaBody,
} from "./varshaphal";

const DAY = 86400000;
const deg = (sign: number, d: number) => sign * 30 + d;

const born = (localDateTime: string, latitude: number, longitude: number, timezone = "Asia/Kolkata") =>
  computeKundli({ name: "x", gender: "male", localDateTime, timezone, latitude, longitude, place: "p" });

const births = [
  born("1990-01-01T00:10", 28.61, 77.21),
  born("1995-08-15T14:30", 19.08, 72.88),
  born("1984-02-29T06:05", -33.87, 151.21, "Australia/Sydney"),
  born("2000-12-31T23:50", -54.8, -68.3, "America/Argentina/Ushuaia"),
  born("1961-08-04T19:24", 21.3, -157.86, "Pacific/Honolulu"),
  born("1978-06-21T12:00", 69.65, 18.96, "Europe/Oslo"),
];

describe("solar return", () => {
  it("puts the sidereal Sun back on its natal longitude, years 1 to 90", () => {
    for (const k of births) {
      const natal = siderealLongitude("Sun", k.utcMs);
      let previous = k.utcMs;
      for (let n = 1; n <= 90; n++) {
        const t = solarReturnMs(k, n);
        expect(Math.abs(angleDiff(siderealLongitude("Sun", t), natal))).toBeLessThan(0.0001);
        expect(Math.abs((t - previous) / DAY - 365.2564)).toBeLessThan(0.03);
        previous = t;
      }
    }
  });

  it("is found to under a second", () => {
    const k = births[1];
    const natal = siderealLongitude("Sun", k.utcMs);
    const t = solarReturnMs(k, 30);
    expect(angleDiff(siderealLongitude("Sun", t - 1000), natal)).toBeLessThan(0);
    expect(angleDiff(siderealLongitude("Sun", t + 1000), natal)).toBeGreaterThan(0);
  });

  it("names the running varsha", () => {
    const k = births[1];
    const v = varshaphal(k, 2026);
    expect(varshaYearAt(k, v.start + 1000)).toBe(2026);
    expect(varshaYearAt(k, v.start - 1000)).toBe(2025);
    expect(varshaYearAt(k, k.utcMs + 1000)).toBe(1995);
  });

  it("rejects a year before birth", () => {
    expect(() => varshaphal(births[1], 1994)).toThrow(/before the birth year/);
  });
});

describe("annual chart", () => {
  it("moves the muntha one sign a year and returns it every 12", () => {
    const k = births[1];
    for (let y = 1996; y < 2020; y++) {
      const a = varshaphal(k, y).muntha.sign;
      expect(varshaphal(k, y + 1).muntha.sign).toBe((a + 1) % 12);
      expect(varshaphal(k, y + 12).muntha.sign).toBe(a);
    }
    expect(varshaphal(k, 1995).muntha.sign).toBe(k.lagna.sign);
  });

  it("is complete and finite in both hemispheres", () => {
    for (const k of births) {
      const first = Number(k.birth.localDateTime.slice(0, 4));
      for (const n of [0, 1, 17, 45, 90]) {
        const v = varshaphal(k, first + n);
        expect(Number.isFinite(v.lagna.longitude)).toBe(true);
        expect(v.planets).toHaveLength(9);
        expect(v.sahams).toHaveLength(6);
        for (const s of v.sahams) expect(s.longitude).toBeGreaterThanOrEqual(0);
        expect(v.areas.map((a) => a.house)).toEqual([1, 2, 4, 5, 7, 9, 10, 11]);
        expect(v.officeBearers).toHaveLength(5);
        for (const b of v.officeBearers) {
          expect(b.bala.total).toBeGreaterThan(0);
          expect(b.bala.total).toBeLessThanOrEqual(20);
        }
        if (v.yearLord.reason === "strongest") {
          const seeing = v.officeBearers.filter((b) => b.aspect);
          expect(v.yearLord.bala.total).toBeCloseTo(Math.max(...seeing.map((b) => b.bala.total)), 1);
        }
        expect(v.muntha.lord).toBe(SIGN_LORDS[v.muntha.sign]);

        expect(v.mudda[0].start).toBe(v.start);
        expect(v.mudda[v.mudda.length - 1].end).toBe(v.end);
        v.mudda.forEach((p, i) => {
          expect(p.end).toBeGreaterThan(p.start);
          if (i) expect(p.start).toBe(v.mudda[i - 1].end);
        });
        expect(v.mudda.reduce((sum, p) => sum + p.end - p.start, 0)).toBe(v.end - v.start);
      }
    }
  });

  it("casts for another place when asked", () => {
    const k = births[1];
    const home = varshaphal(k, 2026);
    const away = varshaphal(k, 2026, { latitude: 51.5, longitude: -0.13 });
    expect(away.start).toBe(home.start);
    expect(away.lagna.longitude).not.toBeCloseTo(home.lagna.longitude, 0);
  });
});

// P.V.R. Narasimha Rao, "Redefining Tajaka varshaphal charts", examples 1–4:
// the charts he labels "old" are the sidereal Lahiri return used here.
// https://www.vedicastrologer.org/articles/pp_tajaka.pdf
// He prints no longitudes for the Rasi chart, so the checks are the house
// placements his text states (the lagna sign follows from the lordships).
describe("published annual charts", () => {
  const S = { Ar: 0, Ta: 1, Ge: 2, Cn: 3, Le: 4, Vi: 5, Li: 6, Sc: 7, Sg: 8, Cp: 9, Aq: 10, Pi: 11 };
  const look = (v: ReturnType<typeof varshaphal>) => {
    const p = (id: string) => v.planets.find((x) => x.id === id)!;
    return {
      house: (id: string) => p(id).house,
      d7: (id: string) => vargaSign(p(id).longitude, "D7"),
      d7Lagna: vargaSign(v.lagna.longitude, "D7"),
    };
  };

  it("example 1 (born 1970-04-04, year 1987)", () => {
    const v = varshaphal(born("1970-04-04T17:50:40", 16 + 10 / 60, 81 + 8 / 60), 1987);
    const c = look(v);
    expect(v.lagna.sign).toBe(S.Cp);
    expect(c.house("Mars")).toBe(5);
    expect(c.house("Venus")).toBe(c.house("Mercury")); // 5th lord with 9th lord
  });

  it("example 2 (born 1970-10-05, year 1999)", () => {
    const v = varshaphal(born("1970-10-05T12:32:20", 15 + 49 / 60, 80 + 21 / 60), 1999);
    const c = look(v);
    expect(v.lagna.sign).toBe(S.Ge);
    expect(c.house("Mercury")).toBe(5);
    expect(c.d7Lagna).toBe(S.Le);
    expect(c.d7("Sun")).toBe(S.Cn); // lagna lord in the 12th of D-7
    expect(v.planets.find((p) => p.id === "Jupiter")!.retrograde).toBe(true);
  });

  it("example 3 (born 1972-05-14, year 2004), including printed D-7 longitudes", () => {
    const v = varshaphal(born("1972-05-14T08:13:30", 23 + 50 / 60, 73), 2004);
    const c = look(v);
    expect(v.lagna.sign).toBe(S.Le);
    expect(c.house("Jupiter")).toBe(1);
    expect(c.d7Lagna).toBe(S.Li);
    expect([c.d7("Sun"), c.d7("Moon")]).toEqual([S.Li, S.Li]);
    expect(c.d7("Venus")).toBe(S.Ge);
    expect(c.d7("Saturn")).toBe(S.Vi);
    // Expanded D-7 longitude in degrees: 7 × the offset inside the division
    const expanded = (lon: number) => vargaSign(lon, "D7") * 30 + ((lon % 30) % (30 / 7)) * 7;
    const mercury = v.planets.find((p) => p.id === "Mercury")!.longitude;
    // printed 29Ar07: 0.25° of D-7 is about 2′ of the real sky
    expect(Math.abs(expanded(mercury) - (29 + 7 / 60))).toBeLessThan(0.25);
    // printed 8Li00 for the lagna: 1.5° of D-7 is under a minute of clock time
    expect(Math.abs(expanded(v.lagna.longitude) - deg(S.Li, 8))).toBeLessThan(1.5);
  });

  it("example 4 (born 1975-07-13, year 2003)", () => {
    const v = varshaphal(born("1975-07-13T16:02:00", 16 + 42 / 60, 81 + 6 / 60), 2003);
    const c = look(v);
    expect(v.lagna.sign).toBe(S.Cp);
    expect([c.house("Saturn"), c.house("Venus")]).toEqual([6, 6]);
    expect(c.d7Lagna).toBe(S.Sg);
    expect([c.d7("Sun"), c.d7("Jupiter"), c.d7("Mars")]).toEqual([S.Sg, S.Cn, S.Ta]);
  });
});

describe("pancha-vargiya tables", () => {
  it("has hadda rows of 30 degrees and Chaldean decans", () => {
    for (const row of HADDA) expect(row.reduce((s, p) => s + p.degrees, 0)).toBe(30);
    expect(haddaLord(deg(0, 5))).toBe("Jupiter");
    expect(haddaLord(deg(0, 6))).toBe("Venus");
    expect([0, 10, 20, 30].map(drekkanaLord)).toEqual(["Mars", "Sun", "Venus", "Mercury"]);
    expect(drekkanaLord(359)).toBe("Mars");
  });
});

const body = (id: YogaBody["id"], sign: number, degInSign: number, speed: number): YogaBody => ({
  id,
  sign,
  degInSign,
  speed,
});

describe("Tajika aspects and yogas", () => {
  it("does not aspect the 2nd, 6th, 8th or 12th", () => {
    for (const s of [1, 5, 7, 11]) expect(tajikaAspect(0, s)).toBeNull();
    expect(tajikaAspect(0, 4)?.kind).toBe("friendly");
    expect(tajikaAspect(0, 6)?.kind).toBe("inimical");
  });

  it("separates at a full degree (Hayanaratna: Jupiter 16° Sg, Mercury 17° Ge)", () => {
    const j = body("Jupiter", 8, 16, 0.1);
    expect(ithasalaBetween(body("Mercury", 2, 17, 1.4), j)?.type).toBe("ishrafa");
    expect(ithasalaBetween(body("Mercury", 2, 16.5, 1.4), j)?.type).toBe("ithasala");
    expect(ithasalaBetween(body("Mercury", 2, 10, 1.4), j)?.type).toBe("ithasala");
    expect(ithasalaBetween(body("Mercury", 2, 2, 1.4), j)).toBeNull(); // outside orb
    expect(ithasalaBetween(body("Mercury", 2, 10, -0.5), j)).toBeNull(); // retrograde
  });

  it("finds Yamaya in the Samjnatantra example", () => {
    const sky = [body("Venus", 0, 16, 1.2), body("Moon", 1, 6, 13), body("Jupiter", 3, 10, 0.1)];
    expect(yogasBetween(sky, "Venus", "Moon")).toEqual([
      { type: "yamaya", planets: ["Venus", "Moon"], via: "Jupiter" },
    ]);
  });

  it("finds Nakta, Manau and Kamboola", () => {
    // Mercury 10° Leo and Jupiter 12° Pisces cannot see each other; the Moon carries
    const nakta = [body("Mercury", 4, 10, 1.2), body("Jupiter", 11, 12, 0.1), body("Moon", 7, 11, 13)];
    expect(yogasBetween(nakta, "Mercury", "Jupiter").map((y) => y.type)).toEqual(["nakta"]);

    const sky = [
      body("Venus", 0, 10, 1.2),
      body("Jupiter", 4, 13, 0.1),
      body("Saturn", 6, 11, 0.05),
      body("Moon", 2, 8, 13),
    ];
    expect(yogasBetween(sky, "Venus", "Jupiter").map((y) => y.type)).toEqual([
      "ithasala",
      "manau",
      "kamboola",
    ]);
  });
});

describe("sahams", () => {
  it("matches the two Samjnatantra worked examples of Punya", () => {
    const sun = deg(4, 8 + 10 / 60);
    const moon = deg(6, 12 + 10 / 60);
    expect(sahamPoint(moon, sun, deg(8, 10))).toBeCloseTo(deg(11, 14), 6); // day
    expect(sahamPoint(sun, moon, deg(2, 14))).toBeCloseTo(deg(0, 10), 6); // night
  });
});

// Encyclopedia of Vedic Astrology, Tajika dashas: Rajiv Gandhi's 41st year
// (Moon 4s17°08′, 40 years completed), given on the 360-day reckoning.
// https://tagtoadawal.blogspot.com/2013/01/encyclopedia-of-vedic-astrology-tajik_31.html
describe("mudda dasha", () => {
  it("matches the published order and lengths", () => {
    const periods = muddaDasha(deg(4, 17 + 8 / 60), 40, 0, 360 * DAY);
    expect(periods.map((p) => p.lord)).toEqual([
      "Rahu", "Jupiter", "Saturn", "Mercury", "Ketu", "Venus", "Sun", "Moon", "Mars", "Rahu",
    ]);
    const days = [38.61, 48, 57, 51, 21, 60, 18, 30, 21, 15.39];
    periods.forEach((p, i) => expect((p.end - p.start) / DAY).toBeCloseTo(days[i], 1));
  });
});

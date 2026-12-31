// Validation against known panchang dates (Drik Panchang 2024 reference):
// Paush Purnima was 25 Jan 2024; Amavasya 9 Feb 2024; Makar Sankranti 15 Jan
// 2024; Amanta Magha began with the 9 Feb new moon; Vikram Samvat 2081
// began at Chaitra (9 Apr 2024).

import { describe, it, expect } from "vitest";
import {
  buildMonthCalendar,
  lunarMonthInfo,
  dayTimings,
  LUNAR_MONTHS,
} from "./hinduCalendar";

const DELHI = { lat: 28.6139, lon: 77.209, tz: "Asia/Kolkata" };

describe("hindu calendar month grid", () => {
  const jan2024 = buildMonthCalendar(2024, 0, DELHI.lat, DELHI.lon, DELHI.tz);

  it("marks Purnima on 25 Jan 2024", () => {
    const d25 = jan2024.find((d) => d.day === 25)!;
    expect(d25.isPurnima).toBe(true);
    expect(d25.paksha).toBe("shukla");
    // Moon should be nearly full (elongation near 180°)
    expect(Math.abs(d25.elongation - 180)).toBeLessThan(15);
  });

  it("marks Makar Sankranti on 15 Jan 2024", () => {
    const d15 = jan2024.find((d) => d.day === 15)!;
    expect(d15.sankrantiSign).toBe(9); // Capricorn
  });

  it("has exactly one sankranti in the month", () => {
    expect(jan2024.filter((d) => d.sankrantiSign !== undefined).length).toBe(1);
  });

  it("marks Amavasya on 9 Feb 2024 and new moon is dark", () => {
    const feb2024 = buildMonthCalendar(2024, 1, DELHI.lat, DELHI.lon, DELHI.tz);
    const d9 = feb2024.find((d) => d.day === 9)!;
    expect(d9.isAmavasya).toBe(true);
    const nearNew = d9.elongation > 330 || d9.elongation < 15;
    expect(nearNew).toBe(true);
  });

  it("tithis progress monotonically through the month (mod 30)", () => {
    for (let i = 1; i < jan2024.length; i++) {
      const diff = (jan2024[i].tithi - jan2024[i - 1].tithi + 30) % 30;
      expect(diff).toBeLessThanOrEqual(2); // 0 (rare), 1 or 2 (kshaya tithi)
    }
  });
});

describe("festivals (validated against 2024 panchang)", () => {
  const fest = (year: number, month: number) =>
    buildMonthCalendar(year, month, DELHI.lat, DELHI.lon, DELHI.tz);

  it("Diwali falls on 31 Oct or 1 Nov 2024", () => {
    const oct = fest(2024, 9);
    const nov = fest(2024, 10);
    const days = [...oct, ...nov].filter((d) =>
      d.festivals.some((f) => f.en.includes("Diwali"))
    );
    expect(days.length).toBeGreaterThanOrEqual(1);
    const labels = days.map(
      (d) => `${new Date(d.dayStartMs + 12 * 3600 * 1000).getMonth()}-${d.day}`
    );
    expect(labels.some((l) => l === "9-31" || l === "10-1")).toBe(true);
  });

  it("Maha Shivratri on 8 Mar 2024", () => {
    const mar = fest(2024, 2);
    const day = mar.find((d) => d.festivals.some((f) => f.en.includes("Shivratri")));
    expect(day?.day).toBe(8);
  });

  it("Krishna Janmashtami on 26 Aug 2024 (±1 day)", () => {
    const aug = fest(2024, 7);
    const day = aug.find((d) => d.festivals.some((f) => f.en.includes("Janmashtami")));
    expect(day).toBeDefined();
    expect(Math.abs(day!.day - 26)).toBeLessThanOrEqual(1);
  });

  it("Makar Sankranti named on 15 Jan 2024", () => {
    const jan = fest(2024, 0);
    const d15 = jan.find((d) => d.day === 15)!;
    expect(d15.festivals.some((f) => f.en.includes("Makar Sankranti"))).toBe(true);
  });

  it("Holi (Dhulandi) on 25 Mar 2024", () => {
    const mar = fest(2024, 2);
    const day = mar.find((d) => d.festivals.some((f) => f.en.includes("Holi (")));
    expect(day?.day).toBe(25);
  });
});

describe("day timings", () => {
  it("Rahu Kaal on Monday is the 2nd octant of the day", () => {
    const jan = buildMonthCalendar(2024, 0, DELHI.lat, DELHI.lon, DELHI.tz);
    const monday = jan.find((d) => d.weekday === 1 && d.sunriseMs && d.sunsetMs)!;
    const tm = dayTimings(monday);
    const span = monday.sunsetMs! - monday.sunriseMs!;
    expect(tm.rahuKaal![0]).toBeCloseTo(monday.sunriseMs! + span / 8, -3);
    expect(tm.rahuKaal![1]).toBeCloseTo(monday.sunriseMs! + span / 4, -3);
  });
  it("Abhijit straddles solar noon and is absent on Wednesday", () => {
    const jan = buildMonthCalendar(2024, 0, DELHI.lat, DELHI.lon, DELHI.tz);
    const thu = jan.find((d) => d.weekday === 4 && d.sunriseMs && d.sunsetMs)!;
    const tm = dayTimings(thu);
    const mid = (thu.sunriseMs! + thu.sunsetMs!) / 2;
    expect(tm.abhijit![0]).toBeLessThan(mid);
    expect(tm.abhijit![1]).toBeGreaterThan(mid);
    const wed = jan.find((d) => d.weekday === 3 && d.sunriseMs && d.sunsetMs)!;
    expect(dayTimings(wed).abhijit).toBeNull();
  });
});

describe("lunar month (Amanta) and Vikram Samvat", () => {
  it("mid-Jan 2024 falls in Pausha", () => {
    const m = lunarMonthInfo(Date.UTC(2024, 0, 20, 12));
    expect(LUNAR_MONTHS[m.index].en).toBe("Pausha");
  });
  it("mid-Feb 2024 falls in Magha", () => {
    const m = lunarMonthInfo(Date.UTC(2024, 1, 20, 12));
    expect(LUNAR_MONTHS[m.index].en).toBe("Magha");
  });
  it("mid-Apr 2024 is Chaitra, Vikram Samvat 2081", () => {
    const m = lunarMonthInfo(Date.UTC(2024, 3, 15, 12));
    expect(LUNAR_MONTHS[m.index].en).toBe("Chaitra");
    expect(m.vikramSamvat).toBe(2081);
  });
});

describe("Adhika masa (2026 has Adhika Jyeshtha, 17 May – 15 Jun)", () => {
  const cal = (m: number) => buildMonthCalendar(2026, m, DELHI.lat, DELHI.lon, DELHI.tz);
  const may = cal(4);
  const jun = cal(5);
  const jul = cal(6);
  const all = [...may, ...jun, ...jul];
  const daysOf = (name: string) =>
    all.filter((d) => d.festivals.some((f) => f.en.startsWith(name)));

  it("flags the intercalary month and names it Jyeshtha", () => {
    const d = may.find((x) => x.day === 25)!;
    expect(d.adhika).toBe(true);
    expect(LUNAR_MONTHS[d.lunarMonth].en).toBe("Jyeshtha");
    const nija = jun.find((x) => x.day === 20)!;
    expect(nija.adhika).toBe(false);
    expect(LUNAR_MONTHS[nija.lunarMonth].en).toBe("Jyeshtha");
    expect(LUNAR_MONTHS[jul.find((x) => x.day === 20)!.lunarMonth].en).toBe("Ashadha");
  });

  it("keeps no festivals inside the Adhika month", () => {
    expect(all.filter((d) => d.adhika && d.festivals.length > 0)).toEqual([]);
  });

  it("puts Vat Purnima on 29 Jun and Guru Purnima once, on 29 Jul", () => {
    expect(daysOf("Vat Purnima").map((d) => d.day)).toEqual([29]);
    const guru = daysOf("Guru Purnima");
    expect(guru.length).toBe(1);
    expect(guru[0].day).toBe(29);
    expect(jul.includes(guru[0])).toBe(true);
  });

  it("puts Devshayani Ekadashi in July only", () => {
    const d = daysOf("Devshayani");
    expect(d.length).toBe(1);
    expect(jul.includes(d[0])).toBe(true);
  });

  it("lunarMonthInfo reports the Adhika flag", () => {
    expect(lunarMonthInfo(Date.UTC(2026, 4, 25)).adhika).toBe(true);
    expect(lunarMonthInfo(Date.UTC(2026, 5, 25)).adhika).toBe(false);
  });
});

describe("night-time festivals are never dropped or doubled", () => {
  const datesOf = (year: number, month: number, name: string) =>
    buildMonthCalendar(year, month, DELHI.lat, DELHI.lon, DELHI.tz)
      .filter((d) => d.festivals.some((f) => f.en.startsWith(name)))
      .map((d) => d.date);

  it("Karwa Chauth on 29 Oct 2026 (Chaturthi spans no midnight)", () => {
    expect(datesOf(2026, 9, "Karwa Chauth")).toEqual(["2026-10-29"]);
  });

  it("Holika Dahan in 2029 and 2030, Holi on the following day", () => {
    for (const year of [2029, 2030]) {
      const holika = [1, 2].flatMap((m) => datesOf(year, m, "Holika Dahan"));
      const holi = [1, 2].flatMap((m) => datesOf(year, m, "Holi ("));
      expect(holika).toHaveLength(1);
      expect(holi).toHaveLength(1);
      expect(Date.parse(holi[0]) - Date.parse(holika[0])).toBe(86400 * 1000);
    }
    expect(datesOf(2029, 1, "Holika Dahan")).toEqual(["2029-02-28"]);
    expect(datesOf(2030, 2, "Holika Dahan")).toEqual(["2030-03-19"]);
  });

  it("Maha Shivratri in 2031", () => {
    expect([1, 2].flatMap((m) => datesOf(2031, m, "Maha Shivratri"))).toEqual(["2031-02-20"]);
  });

  it("every festival appears exactly once per year of its lunar month", () => {
    const count = new Map<string, number>();
    for (let y = 2024; y <= 2033; y++)
      for (let m = 0; m < 12; m++)
        for (const d of buildMonthCalendar(y, m, DELHI.lat, DELHI.lon, DELHI.tz))
          for (const f of d.festivals) count.set(f.en, (count.get(f.en) ?? 0) + 1);
    // ten lunar years fit in the ten calendar years, give or take the edges
    for (const [name, n] of count) {
      expect(n, name).toBeGreaterThanOrEqual(9);
      expect(n, name).toBeLessThanOrEqual(11);
    }
    expect(count.size).toBe(35);
  }, 30000);
});

describe("Sankranti is dated by the ingress", () => {
  const makar = (year: number) =>
    buildMonthCalendar(year, 0, DELHI.lat, DELHI.lon, DELHI.tz).find((d) => d.sankrantiSign === 9)!;

  it("Makar 2025 falls on 14 Jan IST (ingress that morning)", () => {
    const d = makar(2025);
    expect(d.date).toBe("2025-01-14");
    expect(d.sankrantiMs!).toBeGreaterThan(d.dayStartMs);
    expect(d.sankrantiMs!).toBeLessThan(d.sunsetMs!);
  });

  it("an ingress after sunset goes to the next day (Makar 2024)", () => {
    const d = makar(2024);
    expect(d.date).toBe("2024-01-15");
    expect(d.sankrantiMs!).toBeLessThan(d.sunriseMs!);
  });

  it("marks an ingress that lands on the 1st of a month", () => {
    const all = [];
    for (let m = 0; m < 12; m++) all.push(...buildMonthCalendar(2026, m, DELHI.lat, DELHI.lon, DELHI.tz));
    expect(all.filter((d) => d.sankrantiSign !== undefined)).toHaveLength(12);
  });
});

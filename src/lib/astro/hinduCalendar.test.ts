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

  // Ganga Dussehra is the exception: Drik Panchang keeps it in an Adhika
  // Jyeshtha (25 May 2026) and not again in the Nija month.
  it("keeps only Ganga Dussehra inside the Adhika month", () => {
    const inside = all
      .filter((d) => d.adhika && d.festivals.length > 0)
      .map((d) => [d.date, ...d.festivals.map((f) => f.en)]);
    expect(inside).toEqual([["2026-05-25", "Ganga Dussehra"]]);
    expect(daysOf("Ganga Dussehra").map((d) => d.date)).toEqual(["2026-05-25"]);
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

// Confirmed on 1 Jan 2027 against Drik Panchang's New Delhi yearly calendar,
// drikpanchang.com/calendars/hindu/hinducalendar.html?year=Y&geoname-id=1261481
// for Y = 2024…2030. Holika Dahan 2026 was also checked on its timings page
// (festivals-holika-dahan-timings.html), and the Mesha Sankranti 2024 rule on
// sankranti/mesha-sankranti-date-time.html. Columns are MM-DD for 2024…2030.
const DRIK_DELHI: Record<string, string> = {
  "Holika Dahan": "03-24 03-13 03-03 03-21 03-10 02-28 03-19",
  "Holi (": "03-25 03-14 03-04 03-22 03-11 03-01 03-20",
  Dhanteras: "10-29 10-18 11-06 10-27 10-15 11-04 10-24",
  "Raksha Bandhan": "08-19 08-09 08-28 08-17 08-05 08-23 08-13",
  Diwali: "11-01 10-20 11-08 10-29 10-17 11-05 10-26",
  Govardhan: "11-02 10-22 11-10 10-30 10-18 11-06 10-27",
  "Bhai Dooj": "11-03 10-23 11-11 10-31 10-19 11-07 10-28",
  Dussehra: "10-12 10-02 10-20 10-09 09-27 10-16 10-06",
  "Ganesh Chaturthi": "09-07 08-27 09-14 09-04 08-23 09-11 09-01",
  "Rama Navami": "04-17 04-06 03-26 04-15 04-03 04-23 04-12",
  "Krishna Janmashtami": "08-26 08-15 09-04 08-25 08-13 09-01 08-21",
  "Maha Shivratri": "03-08 02-26 02-15 03-06 02-23 02-11 03-02",
  "Makar Sankranti": "01-15 01-14 01-14 01-15 01-15 01-14 01-14",
  "Mesha Sankranti": "04-13 04-14 04-14 04-14 04-13 04-14 04-14",
  "Vasant Panchami": "02-14 02-02 01-23 02-11 01-31 01-19 02-07",
  "Gudi Padwa": "04-09 03-30 03-19 04-07 03-27 04-14 04-03",
  "Hanuman Jayanti": "04-23 04-12 04-02 04-20 04-09 04-28 04-18",
  "Akshaya Tritiya": "05-10 04-30 04-19 05-09 04-27 05-16 05-05",
  "Buddha Purnima": "05-23 05-12 05-01 05-20 05-08 05-27 05-17",
  "Ganga Dussehra": "06-16 06-05 05-25 06-13 06-02 06-21 06-11",
  "Vat Purnima": "06-21 06-10 06-29 06-18 06-06 06-25 06-15",
  "Devshayani Ekadashi": "07-17 07-06 07-25 07-14 07-02 07-21 07-11",
  "Guru Purnima": "07-21 07-10 07-29 07-18 07-06 07-25 07-15",
  "Nag Panchami": "08-09 07-29 08-17 08-06 07-26 08-14 08-04",
  "Anant Chaturdashi": "09-17 09-06 09-25 09-14 09-02 09-21 09-10",
  "Pitru Paksha": "09-18 09-08 09-27 09-16 09-04 09-23 09-12",
  "Sarva Pitru": "10-02 09-21 10-10 09-29 09-18 10-07 09-27",
  "Sharad Navratri": "10-03 09-22 10-11 09-30 09-19 10-08 09-28",
  "Durga Ashtami": "10-11 09-30 10-19 10-07 09-26 10-14 10-04",
  "Sharad Purnima": "10-16 10-06 10-25 10-14 10-02 10-21 10-10",
  "Karwa Chauth": "10-20 10-10 10-29 10-18 10-07 10-26 10-15",
  "Chhath Puja": "11-07 10-27 11-15 11-04 10-23 11-11 11-01",
  "Devutthana Ekadashi": "11-12 11-01 11-20 11-10 10-28 11-16 11-05",
  "Kartik Purnima": "11-15 11-05 11-24 11-14 11-02 11-21 11-10",
  "Gita Jayanti": "12-11 12-01 12-20 12-09 11-27 12-16 12-05",
};

describe("festival time rules agree with Drik Panchang, New Delhi 2024–2030", () => {
  // Built once: every festival reads the same seven years
  const years = new Map<number, ReturnType<typeof buildMonthCalendar>>();
  const yearDays = (year: number) => {
    let days = years.get(year);
    if (!days) {
      days = Array.from({ length: 12 }, (_, m) => buildMonthCalendar(year, m, DELHI.lat, DELHI.lon, DELHI.tz)).flat();
      years.set(year, days);
    }
    return days;
  };
  for (const [name, row] of Object.entries(DRIK_DELHI)) {
    it(name.replace(" (", ""), () => {
      const ours = row.split(" ").map((_, i) => {
        const year = 2024 + i;
        const dates: string[] = [];
        for (const d of yearDays(year))
          if (d.festivals.some((f) => f.en.startsWith(name))) dates.push(d.date);
        return dates.join(",");
      });
      expect(ours).toEqual(row.split(" ").map((d, i) => `${2024 + i}-${d}`));
    }, 30000);
  }
});

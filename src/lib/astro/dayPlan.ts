// What a day's hours are good and bad for: the clear stretches (a good
// choghadiya with Rahu Kaal, Yamaganda and Gulika cut out, and the horas that
// run inside it) and the stretches to keep important work out of. The times
// are exact and need no network; the AI plan is written from them.

import type { PlanetId } from "./types";
import { choghadiya, horas, type TimeSlot } from "./advanced";
import { clearAbhijit, dayTimings, type CalendarDayInfo } from "./hinduCalendar";

interface Bi {
  en: string;
  hi: string;
}
export interface Advice {
  do: Bi;
  avoid: Bi;
}

/** Keyed by the choghadiya's lord, as in CHOGHADIYA */
export const CHOGHADIYA_ADVICE: Record<PlanetId, Advice> = {
  Moon: {
    do: { en: "Any good work: new starts, health care, family matters", hi: "कोई भी शुभ कार्य: नई शुरुआत, स्वास्थ्य, पारिवारिक कार्य" },
    avoid: { en: "Nothing in particular", hi: "कोई विशेष मनाही नहीं" },
  },
  Jupiter: {
    do: { en: "Worship, ceremonies, study, marriage talks", hi: "पूजा, संस्कार, अध्ययन, विवाह की बात" },
    avoid: { en: "Arguments and dishonest dealings", hi: "विवाद और अनुचित व्यवहार" },
  },
  Mercury: {
    do: { en: "Business, buying and selling, interviews, learning", hi: "व्यापार, क्रय-विक्रय, साक्षात्कार, सीखना" },
    avoid: { en: "Idling: gains come to those who act", hi: "आलस्य: लाभ कर्म करने वाले को मिलता है" },
  },
  Venus: {
    do: { en: "Travel, vehicles, errands, routine work", hi: "यात्रा, वाहन, छोटे काम, नियमित कार्य" },
    avoid: { en: "Commitments meant to last for years", hi: "वर्षों तक चलने वाले वचन या अनुबंध" },
  },
  Sun: {
    do: { en: "Government and official work", hi: "सरकारी और आधिकारिक कार्य" },
    avoid: { en: "New starts, family decisions, asking for favours", hi: "नई शुरुआत, पारिवारिक निर्णय, सहायता माँगना" },
  },
  Saturn: {
    do: { en: "Cleaning, repairs, finishing old work", hi: "सफ़ाई, मरम्मत, पुराने काम पूरे करना" },
    avoid: { en: "New starts, big spending, travel", hi: "नई शुरुआत, बड़ा खर्च, यात्रा" },
  },
  Mars: {
    do: { en: "Exercise, sport, facing a competitor", hi: "व्यायाम, खेल, प्रतिस्पर्धा का सामना" },
    avoid: { en: "Arguments, agreements, beginning a treatment that can wait", hi: "विवाद, अनुबंध, टल सकने वाला उपचार आरंभ करना" },
  },
  Rahu: { do: { en: "", hi: "" }, avoid: { en: "", hi: "" } },
  Ketu: { do: { en: "", hi: "" }, avoid: { en: "", hi: "" } },
};

export const HORA_ADVICE: Record<PlanetId, Advice> = {
  Sun: {
    do: { en: "Officials, seniors, job applications", hi: "अधिकारी, वरिष्ठ, नौकरी के आवेदन" },
    avoid: { en: "Ego clashes", hi: "अहं का टकराव" },
  },
  Moon: {
    do: { en: "Travel, family, food, public dealings", hi: "यात्रा, परिवार, भोजन, जनसंपर्क" },
    avoid: { en: "Decisions made in emotion", hi: "भावना में लिए निर्णय" },
  },
  Mars: {
    do: { en: "Exercise, property, machines, bold action", hi: "व्यायाम, संपत्ति, मशीनें, साहसिक कार्य" },
    avoid: { en: "Quarrels, taking loans", hi: "झगड़ा, ऋण लेना" },
  },
  Mercury: {
    do: { en: "Writing, calls, accounts, trade, study", hi: "लेखन, फ़ोन, हिसाब, व्यापार, अध्ययन" },
    avoid: { en: "Careless promises", hi: "बिना सोचे वचन" },
  },
  Jupiter: {
    do: { en: "Teaching, advice, savings, ceremonies", hi: "शिक्षण, परामर्श, बचत, संस्कार" },
    avoid: { en: "Overpromising", hi: "बढ़ा-चढ़ाकर वादे" },
  },
  Venus: {
    do: { en: "Relationships, art, clothes, celebrations", hi: "संबंध, कला, वस्त्र, उत्सव" },
    avoid: { en: "Harsh words, overspending", hi: "कटु वचन, फ़िज़ूलखर्ची" },
  },
  Saturn: {
    do: { en: "Hard work, cleaning, repairs, old tasks", hi: "परिश्रम, सफ़ाई, मरम्मत, पुराने काम" },
    avoid: { en: "New starts, celebrations", hi: "नई शुरुआत, उत्सव" },
  },
  Rahu: { do: { en: "", hi: "" }, avoid: { en: "", hi: "" } },
  Ketu: { do: { en: "", hi: "" }, avoid: { en: "", hi: "" } },
};

export type Blocked = "rahu" | "yamaganda" | "gulika";

export interface GoodWindow {
  start: number;
  end: number;
  /** choghadiya lord */
  lord: PlanetId;
  night: boolean;
  /** horas inside the window, clipped to it */
  horas: { lord: PlanetId; start: number; end: number }[];
}

export interface AvoidWindow {
  start: number;
  end: number;
  why: Blocked | "choghadiya";
  /** set when `why` is "choghadiya" */
  lord?: PlanetId;
  night: boolean;
}

export interface DayPlan {
  good: GoodWindow[];
  avoid: AvoidWindow[];
  /** the clear part of Abhijit, if any */
  abhijit: [number, number] | null;
}

const GOOD: PlanetId[] = ["Moon", "Jupiter", "Mercury"];
const BAD: PlanetId[] = ["Sun", "Saturn", "Mars"];
/** Shorter leftovers are not worth planning around */
const MIN_MS = 15 * 60_000;

/** What is left of [start, end] once the blocks are taken out */
function subtract(start: number, end: number, blocks: [number, number][]): [number, number][] {
  let parts: [number, number][] = [[start, end]];
  for (const [a, b] of blocks) {
    parts = parts.flatMap(([s, e]): [number, number][] =>
      b <= s || a >= e ? [[s, e]] : [[s, Math.min(e, a)], [Math.max(s, b), e]]
    );
  }
  return parts.filter(([s, e]) => e - s >= MIN_MS);
}

/** From sunrise until local midnight. Null where the Sun does not rise and set. */
export function dayPlan(day: CalendarDayInfo, nextSunrise: number): DayPlan | null {
  const tm = dayTimings(day);
  if (!tm.rahuKaal || !tm.yamaganda || !tm.gulika || day.sunriseMs === undefined || day.sunsetMs === undefined) {
    return null;
  }
  const midnight = day.dayEndMs;
  const today = (s: TimeSlot) => s.start < midnight - MIN_MS;
  const slots = choghadiya(day.sunriseMs, day.sunsetMs, nextSunrise, day.weekday).filter(today);
  const hours = horas(day.sunriseMs, day.sunsetMs, nextSunrise, day.weekday);
  const blocks: [Blocked, [number, number]][] = [
    ["rahu", tm.rahuKaal],
    ["yamaganda", tm.yamaganda],
    ["gulika", tm.gulika],
  ];

  const good = slots
    .filter((s) => GOOD.includes(s.lord))
    .flatMap((s) =>
      subtract(s.start, Math.min(s.end, midnight), blocks.map(([, w]) => w)).map(
        ([start, end]): GoodWindow => ({
          start,
          end,
          lord: s.lord,
          night: s.night,
          horas: hours
            .filter((h) => h.start < end - 60_000 && h.end > start + 60_000)
            .map((h) => ({ lord: h.lord, start: Math.max(h.start, start), end: Math.min(h.end, end) })),
        })
      )
    );

  const avoid: AvoidWindow[] = [
    ...blocks.map(([why, [start, end]]): AvoidWindow => ({ start, end, why, night: false })),
    ...slots
      .filter((s) => BAD.includes(s.lord))
      .map((s): AvoidWindow => ({
        start: s.start,
        end: Math.min(s.end, midnight),
        why: "choghadiya",
        lord: s.lord,
        night: s.night,
      })),
  ].sort((a, b) => a.start - b.start);

  return { good, avoid, abhijit: clearAbhijit(tm.abhijit, blocks.map(([, w]) => w)) };
}

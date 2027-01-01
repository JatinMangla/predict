// Hindu calendar (panchang) month data: tithi at local sunrise for each day,
// the Moon's elongation (for drawing its true appearance), lunar (Amanta)
// month name, Vikram Samvat year, and special-day markers.

import { SearchMoonPhase } from "astronomy-engine";
import { siderealLongitude, riseSetAfter } from "./ephemeris";
import { civilMidnight, zoneName } from "./civil";
import { nakshatraOf } from "./nakshatra";
import { karanaName } from "./panchang";
import { norm360 } from "./constants";

const DAY_MS = 86400 * 1000;

export interface CalendarDayInfo {
  /** UTC ms of the reference moment (local sunrise, or noon fallback) */
  refMs: number;
  /** ms at local midnight (cell identity) */
  dayStartMs: number;
  /** ms at the next local midnight (23 or 25 h later on DST days) */
  dayEndMs: number;
  /** civil date "yyyy-mm-dd" in the calendar's time zone */
  date: string;
  /** Gregorian day of month */
  day: number;
  /** 0–6, 0 = Sunday (local weekday) */
  weekday: number;
  /** 0–29 tithi at sunrise */
  tithi: number;
  paksha: "shukla" | "krishna";
  /** Moon's nakshatra at sunrise, 0–26 */
  nakshatra: number;
  /** Moon's sidereal sign at sunrise, 0–11 */
  moonSign: number;
  /** Sun–Moon elongation 0–360 (drives the moon drawing) */
  elongation: number;
  /** Sun's sidereal sign 0–11 */
  sunSign: number;
  /** exact sunrise/sunset UTC ms when resolvable */
  sunriseMs?: number;
  sunsetMs?: number;
  /** Amanta lunar month 0–11 (index into LUNAR_MONTHS) */
  lunarMonth: number;
  /** true inside an Adhika (intercalary) month — almost no festivals are kept */
  adhika: boolean;
  /** tithis occurring between this sunrise and the next (kshaya-aware) */
  coveredTithis: number[];
  /** festivals falling on this day */
  festivals: { en: string; hi: string }[];
  isPurnima: boolean;
  isAmavasya: boolean;
  isEkadashi: boolean;
  /** set when the Sun enters a new sidereal sign this day (Sankranti) */
  sankrantiSign?: number;
  /** UTC ms of that ingress */
  sankrantiMs?: number;
}

export interface LunarMonthInfo {
  /** 0–11 index into LUNAR_MONTHS */
  index: number;
  vikramSamvat: number;
  /** intercalary month: no Sankranti falls between its two new moons */
  adhika: boolean;
  /** UTC ms of the new moons that open and close this month */
  startMs: number;
  endMs: number;
}

export const LUNAR_MONTHS: { en: string; hi: string }[] = [
  { en: "Chaitra", hi: "चैत्र" },
  { en: "Vaishakha", hi: "वैशाख" },
  { en: "Jyeshtha", hi: "ज्येष्ठ" },
  { en: "Ashadha", hi: "आषाढ़" },
  { en: "Shravana", hi: "श्रावण" },
  { en: "Bhadrapada", hi: "भाद्रपद" },
  { en: "Ashwin", hi: "आश्विन" },
  { en: "Kartik", hi: "कार्तिक" },
  { en: "Margashirsha", hi: "मार्गशीर्ष" },
  { en: "Pausha", hi: "पौष" },
  { en: "Magha", hi: "माघ" },
  { en: "Phalguna", hi: "फाल्गुन" },
];

function elongationAt(ms: number): number {
  return norm360(siderealLongitude("Moon", ms) - siderealLongitude("Sun", ms));
}

/** Exact new moon at or before `ms` (UTC ms) */
function newMoonBefore(ms: number): number {
  const t = SearchMoonPhase(0, new Date(ms - 31 * DAY_MS), 31);
  let last = t ? t.date.getTime() : ms - 29.53 * DAY_MS;
  // walk forward while the next new moon is still not after `ms`
  for (let i = 0; i < 3; i++) {
    const n = SearchMoonPhase(0, new Date(last + DAY_MS), 31);
    if (!n || n.date.getTime() > ms) break;
    last = n.date.getTime();
  }
  return last;
}

/** Exact new moon strictly after `ms` */
function newMoonAfter(ms: number): number {
  const n = SearchMoonPhase(0, new Date(ms + 60_000), 31);
  return n ? n.date.getTime() : ms + 29.53 * DAY_MS;
}

const sunSignAt = (ms: number) => Math.floor(siderealLongitude("Sun", ms) / 30) % 12;

/**
 * Amanta lunar month for an instant: the month runs from one exact new moon
 * to the next and is named after the sign the Sun enters during it (Sun's
 * sign at the opening new moon + 1). If the Sun enters NO new sign between
 * the two new moons, the month is Adhika (intercalary) and shares the name
 * of the month that follows — e.g. Adhika Jyeshtha, 17 May–15 Jun 2026.
 * Vikram Samvat rolls over at Chaitra Shukla Pratipada.
 */
export function lunarMonthInfo(ms: number): LunarMonthInfo {
  const startMs = newMoonBefore(ms);
  const endMs = newMoonAfter(startMs);
  const startSign = sunSignAt(startMs);
  const adhika = sunSignAt(endMs) === startSign;
  const index = (startSign + 1) % 12;

  const d = new Date(ms);
  const gYear = d.getUTCFullYear();
  // Jan–Apr dates still in Margashirsha…Phalguna belong to the previous
  // Samvat year; everything from Chaitra onwards is CE + 57.
  const samvat = gYear + (d.getUTCMonth() <= 3 && index >= 8 ? 56 : 57);
  return { index, vikramSamvat: samvat, adhika, startMs, endMs };
}

/** Month info for many instants, reusing each lunation once computed */
function lunarMonthResolver(): (ms: number) => LunarMonthInfo {
  const seen: LunarMonthInfo[] = [];
  return (ms: number) => {
    const hit = seen.find((m) => ms >= m.startMs && ms < m.endMs);
    if (hit) return hit;
    const info = lunarMonthInfo(ms);
    seen.push(info);
    return info;
  };
}

// ── Festivals (Amanta lunar month + tithi rules; solar for sankrantis) ──
// tithi encoding: 0–14 = Shukla 1..Purnima, 15–29 = Krishna 1..Amavasya

// A festival is observed on the day whose tithi prevails at its own moment:
// sunrise by default, else one of the TimeRules below (Dharmasindhu and
// Nirnayasindhu as applied by Drik Panchang).
type TimeRule =
  | "moonrise" // Karwa Chauth
  | "madhyahna" // middle of the day: Ganesh Chaturthi
  | "aparahna" // afternoon: Dussehra
  | "pradosh" // early evening: Dhanteras
  | "nishita" // midnight: Shivratri, Sharad Purnima
  | "ramNavami" // madhyahna, the second day if Navami reaches both
  | "janmashtami" // nishita, but Rohini can move it to the second day
  | "rakhi" // Purnima of 3 muhurtas after sunrise, else the Bhadra-free evening
  | "akshaya" // Tritiya of 3 muhurtas after sunrise, else by midday
  | "purvahna" // first forenoon the tithi touches: Vasant Panchami
  | "vat" // first day on which Chaturdashi ends within 18 ghatis of sunrise
  | "ekadashi" // sunrise, the day before if no Dwadashi is left to break the fast
  | "diwali" // pradosh, the second day if Amavasya outlasts its sunset by a ghati
  | "holika" // pradosh, free of Bhadra
  | "nextDay"; // the day after the festival listed just before it

const FESTIVALS: {
  month: number;
  tithi: number;
  en: string;
  hi: string;
  rule?: TimeRule;
  /** kept in the Adhika month, not the Nija one, in a year that has both */
  inAdhika?: boolean;
}[] = [
  { month: 0, tithi: 0, en: "Gudi Padwa · Chaitra Navratri begins", hi: "गुड़ी पड़वा · चैत्र नवरात्रि आरंभ" },
  { month: 0, tithi: 8, en: "Rama Navami", hi: "राम नवमी", rule: "ramNavami" },
  { month: 0, tithi: 14, en: "Hanuman Jayanti", hi: "हनुमान जयंती" },
  { month: 1, tithi: 2, en: "Akshaya Tritiya", hi: "अक्षय तृतीया", rule: "akshaya" },
  { month: 1, tithi: 14, en: "Buddha Purnima", hi: "बुद्ध पूर्णिमा" },
  { month: 2, tithi: 9, en: "Ganga Dussehra", hi: "गंगा दशहरा", inAdhika: true },
  { month: 2, tithi: 14, en: "Vat Purnima", hi: "वट पूर्णिमा", rule: "vat" },
  { month: 3, tithi: 10, en: "Devshayani Ekadashi", hi: "देवशयनी एकादशी", rule: "ekadashi" },
  { month: 3, tithi: 14, en: "Guru Purnima", hi: "गुरु पूर्णिमा" },
  { month: 4, tithi: 4, en: "Nag Panchami", hi: "नाग पंचमी" },
  { month: 4, tithi: 14, en: "Raksha Bandhan", hi: "रक्षा बंधन", rule: "rakhi" },
  { month: 4, tithi: 22, en: "Krishna Janmashtami", hi: "कृष्ण जन्माष्टमी", rule: "janmashtami" },
  { month: 5, tithi: 3, en: "Ganesh Chaturthi", hi: "गणेश चतुर्थी", rule: "madhyahna" },
  { month: 5, tithi: 13, en: "Anant Chaturdashi", hi: "अनंत चतुर्दशी" },
  { month: 5, tithi: 15, en: "Pitru Paksha begins", hi: "पितृ पक्ष आरंभ" },
  { month: 5, tithi: 29, en: "Sarva Pitru Amavasya", hi: "सर्व पितृ अमावस्या", rule: "aparahna" },
  { month: 6, tithi: 0, en: "Sharad Navratri begins", hi: "शारदीय नवरात्रि आरंभ" },
  { month: 6, tithi: 7, en: "Durga Ashtami", hi: "दुर्गा अष्टमी" },
  { month: 6, tithi: 9, en: "Dussehra (Vijayadashami)", hi: "दशहरा (विजयादशमी)", rule: "aparahna" },
  { month: 6, tithi: 14, en: "Sharad Purnima", hi: "शरद पूर्णिमा", rule: "nishita" },
  { month: 6, tithi: 18, en: "Karwa Chauth", hi: "करवा चौथ", rule: "moonrise" },
  { month: 6, tithi: 27, en: "Dhanteras", hi: "धनतेरस", rule: "pradosh" },
  { month: 6, tithi: 29, en: "Diwali (Lakshmi Puja)", hi: "दिवाली (लक्ष्मी पूजा)", rule: "diwali" },
  { month: 7, tithi: 0, en: "Govardhan Puja", hi: "गोवर्धन पूजा" },
  { month: 7, tithi: 1, en: "Bhai Dooj", hi: "भाई दूज" },
  { month: 7, tithi: 5, en: "Chhath Puja", hi: "छठ पूजा" },
  { month: 7, tithi: 10, en: "Devutthana Ekadashi · Tulsi Vivah", hi: "देवउठनी एकादशी · तुलसी विवाह", rule: "ekadashi" },
  { month: 7, tithi: 14, en: "Kartik Purnima · Dev Deepawali", hi: "कार्तिक पूर्णिमा · देव दीपावली" },
  { month: 8, tithi: 10, en: "Gita Jayanti", hi: "गीता जयंती", rule: "ekadashi" },
  { month: 10, tithi: 4, en: "Vasant Panchami", hi: "वसंत पंचमी", rule: "purvahna" },
  { month: 10, tithi: 28, en: "Maha Shivratri", hi: "महाशिवरात्रि", rule: "nishita" },
  { month: 11, tithi: 14, en: "Holika Dahan", hi: "होलिका दहन", rule: "holika" },
  { month: 11, tithi: 15, en: "Holi (Dhulandi)", hi: "होली (धुलंडी)", rule: "nextDay" },
];

const SANKRANTI_FESTIVALS: Record<number, { en: string; hi: string }> = {
  9: { en: "Makar Sankranti · Pongal", hi: "मकर संक्रांति · पोंगल" },
  0: { en: "Mesha Sankranti · Baisakhi", hi: "मेष संक्रांति · बैसाखी" },
};

// ── Daily time windows (from sunrise/sunset octants) ────────────────
// Classical part indices (1–8 of the day) per weekday, Sunday first.

const RAHU_PART = [8, 2, 7, 5, 6, 4, 3];
const YAMAGANDA_PART = [5, 4, 3, 2, 1, 7, 6];
const GULIKA_PART = [7, 6, 5, 4, 3, 2, 1];

export interface DayTimings {
  rahuKaal?: [number, number];
  yamaganda?: [number, number];
  gulika?: [number, number];
  /** null on Wednesday (Abhijit is avoided that day) */
  abhijit?: [number, number] | null;
}

export function dayTimings(day: CalendarDayInfo): DayTimings {
  if (day.sunriseMs === undefined || day.sunsetMs === undefined) return {};
  const rise = day.sunriseMs;
  const span = day.sunsetMs - rise;
  if (span <= 0) return {};
  const part = (i: number): [number, number] => [
    rise + ((i - 1) * span) / 8,
    rise + (i * span) / 8,
  ];
  const w = day.weekday;
  const mid = rise + span / 2;
  const abhijitHalf = span / 30; // the 8th of 15 muhurtas
  return {
    rahuKaal: part(RAHU_PART[w]),
    yamaganda: part(YAMAGANDA_PART[w]),
    gulika: part(GULIKA_PART[w]),
    abhijit: w === 3 ? null : [mid - abhijitHalf, mid + abhijitHalf],
  };
}

/**
 * The part of Abhijit outside the given blocked windows: on Fridays Rahu Kaal
 * runs into it. Null when there is none, or under 10 minutes are left.
 */
export function clearAbhijit(
  abhijit: [number, number] | null | undefined,
  blocks: ([number, number] | undefined)[]
): [number, number] | null {
  if (!abhijit) return null;
  let [start, end] = abhijit;
  for (const b of blocks) {
    if (!b || b[1] <= start || b[0] >= end) continue;
    // keep the longer side
    if (b[0] - start > end - b[1]) end = b[0];
    else start = b[1];
  }
  return end - start >= 10 * 60_000 ? [start, end] : null;
}

// ── Personal (kundli-based) day quality ─────────────────────────────

export const TARABALA9: {
  name: { en: string; hi: string };
  en: string;
  hi: string;
  good: boolean | null;
}[] = [
  { name: { en: "Janma", hi: "जन्म" }, en: "Janma", hi: "जन्म", good: null },
  { name: { en: "Sampat", hi: "संपत्" }, en: "Sampat", hi: "संपत्", good: true },
  { name: { en: "Vipat", hi: "विपत्" }, en: "Vipat", hi: "विपत्", good: false },
  { name: { en: "Kshema", hi: "क्षेम" }, en: "Kshema", hi: "क्षेम", good: true },
  { name: { en: "Pratyari", hi: "प्रत्यरि" }, en: "Pratyari", hi: "प्रत्यरि", good: false },
  { name: { en: "Sadhaka", hi: "साधक" }, en: "Sadhaka", hi: "साधक", good: true },
  { name: { en: "Vadha", hi: "वध" }, en: "Vadha", hi: "वध", good: false },
  { name: { en: "Mitra", hi: "मैत्र" }, en: "Mitra", hi: "मैत्र", good: true },
  { name: { en: "Ati-Mitra", hi: "अति मैत्र" }, en: "Ati-Mitra", hi: "अति मैत्र", good: true },
];

/** Chandra bala: favourable transit-Moon houses from the natal Moon */
const CHANDRA_GOOD_HOUSES = [1, 3, 6, 7, 10, 11];

/** What each tarabala day is good for / must avoid (personal guidance) */
export const TARA_GUIDANCE: {
  do: { en: string; hi: string };
  avoid: { en: string; hi: string };
  note: { en: string; hi: string };
}[] = [
  {
    // 0 Janma
    do: { en: "Self-care, planning, worship, light routine work", hi: "आत्म-देखभाल, योजना, पूजा-पाठ, हल्के नियमित कार्य" },
    avoid: { en: "Risky new starts, elective surgery, long journeys", hi: "जोखिम भरी नई शुरुआत, वैकल्पिक शल्य-क्रिया, लंबी यात्रा" },
    note: { en: "Birth-star day: emotions run strong — decide slowly.", hi: "जन्म तारा दिन: भावनाएँ प्रबल — निर्णय धीरे लें।" },
  },
  {
    // 1 Sampat
    do: { en: "Money matters, investments, purchases (gold/property), new ventures", hi: "धन कार्य, निवेश, खरीदारी (स्वर्ण/संपत्ति), नए उद्यम" },
    avoid: { en: "Nothing major — a wealth-giving day", hi: "कोई बड़ी मनाही नहीं — धनदायक दिन" },
    note: { en: "One of the best days for financial gain.", hi: "आर्थिक लाभ के लिए श्रेष्ठ दिनों में से एक।" },
  },
  {
    // 2 Vipat
    do: { en: "Routine chores, clearing pending work, quiet study", hi: "नियमित कार्य, लंबित काम निपटाना, शांत अध्ययन" },
    avoid: { en: "Travel, lending money, arguments, launches, signing deals", hi: "यात्रा, धन उधार, विवाद, नई शुरुआत, अनुबंध" },
    note: { en: "Danger star: risk of loss — double-check everything, drive carefully.", hi: "विपत् तारा: हानि की आशंका — सब दोबारा जाँचें, वाहन सावधानी से चलाएँ।" },
  },
  {
    // 3 Kshema
    do: { en: "Family functions, health treatments, shopping, reconciliation", hi: "पारिवारिक कार्य, चिकित्सा/उपचार, खरीदारी, मेल-मिलाप" },
    avoid: { en: "Nothing major", hi: "कोई बड़ी मनाही नहीं" },
    note: { en: "A day of well-being and protection.", hi: "कल्याण और रक्षा का दिन।" },
  },
  {
    // 4 Pratyari
    do: { en: "Review, research, preparation — finish, don't begin", hi: "समीक्षा, शोध, तैयारी — काम पूर्ण करें, आरंभ न करें" },
    avoid: { en: "Agreements, launches, interviews, confrontation", hi: "अनुबंध, शुभारंभ, साक्षात्कार, टकराव" },
    note: { en: "Obstacle star: keep time buffers, expect delays.", hi: "प्रत्यरि तारा: समय की गुंजाइश रखें, विलंब संभावित।" },
  },
  {
    // 5 Sadhaka
    do: { en: "Goal completion, exams, interviews, meeting seniors, starting projects", hi: "लक्ष्य पूर्ति, परीक्षा, साक्षात्कार, वरिष्ठों से भेंट, परियोजना आरंभ" },
    avoid: { en: "Nothing major", hi: "कोई बड़ी मनाही नहीं" },
    note: { en: "Achievement star: effort succeeds today.", hi: "साधक तारा: आज प्रयास सफल होते हैं।" },
  },
  {
    // 6 Vadha
    do: { en: "Rest, devotion, strictly routine work only", hi: "विश्राम, भक्ति, केवल नियमित कार्य" },
    avoid: { en: "Major decisions, big money moves, elective surgery, long travel", hi: "बड़े निर्णय, बड़े धन-व्यवहार, वैकल्पिक शल्य-क्रिया, लंबी यात्रा" },
    note: { en: "Highest-risk star day — postpone whatever can wait.", hi: "सर्वाधिक जोखिम वाला तारा दिन — जो टल सकता है, टालें।" },
  },
  {
    // 7 Mitra
    do: { en: "Partnerships, networking, proposals, travel, new contacts", hi: "साझेदारी, मेल-जोल, प्रस्ताव, यात्रा, नए संपर्क" },
    avoid: { en: "Nothing major", hi: "कोई बड़ी मनाही नहीं" },
    note: { en: "Friendly star: cooperation flows easily.", hi: "मैत्र तारा: सहयोग सहज मिलता है।" },
  },
  {
    // 8 Ati-Mitra
    do: { en: "All important works — ceremonies, joint ventures, big purchases", hi: "सभी महत्वपूर्ण कार्य — संस्कार, संयुक्त उद्यम, बड़ी खरीद" },
    avoid: { en: "Nothing major", hi: "कोई बड़ी मनाही नहीं" },
    note: { en: "Best-friend star: the most supportive day of the cycle.", hi: "अति मैत्र तारा: चक्र का सबसे अनुकूल दिन।" },
  },
];

export const CHANDRA_WEAK_NOTE = {
  en: "Moon strength is weak today — the mind may be restless; avoid purely emotional decisions and prefer the Abhijit window for anything important.",
  hi: "आज चंद्रबल कमजोर है — मन अशांत रह सकता है; केवल भावनाओं में आकर निर्णय न लें, महत्वपूर्ण कार्य अभिजीत मुहूर्त में करें।",
};

export interface PersonalDayQuality {
  /** 0–8 index into TARABALA9 */
  taraIndex: number;
  taraGood: boolean | null;
  /** transiting Moon's house from natal Moon, 1–12 */
  chandraHouse: number;
  chandraGood: boolean;
  /** overall: 2 = favourable, 1 = mixed, 0 = caution */
  quality: 0 | 1 | 2;
}

export function personalDayQuality(
  day: CalendarDayInfo,
  birthNakshatra: number,
  natalMoonSign: number
): PersonalDayQuality {
  const taraIndex = (((day.nakshatra - birthNakshatra + 27) % 27) % 9 + 9) % 9;
  const taraGood = TARABALA9[taraIndex].good;
  const chandraHouse = ((day.moonSign - natalMoonSign + 12) % 12) + 1;
  const chandraGood = CHANDRA_GOOD_HOUSES.includes(chandraHouse);
  const score = (taraGood === true ? 1 : taraGood === null ? 0.5 : 0) + (chandraGood ? 1 : 0);
  const quality: 0 | 1 | 2 = score >= 1.5 ? 2 : score >= 1 ? 1 : 0;
  return { taraIndex, taraGood, chandraHouse, chandraGood, quality };
}

/** Days computed on each side of the month, so edge days are judged whole */
const PAD_DAYS = 2;

function buildDay(
  year: number,
  month: number, // 0–11
  offset: number, // days from the 1st
  latitude: number,
  longitude: number,
  dayStartMs: number,
  dayEndMs: number
): CalendarDayInfo {
  const civil = new Date(Date.UTC(year, month, 1 + offset));

  const rise = riseSetAfter("Sun", 1, dayStartMs, latitude, longitude, 1.1);
  const sunriseMs = rise !== undefined && rise < dayEndMs ? rise : undefined;
  const sunsetMs = riseSetAfter("Sun", -1, sunriseMs ?? dayStartMs, latitude, longitude, 1);
  const refMs = sunriseMs ?? dayStartMs + 12 * 3600 * 1000;

  const elong = elongationAt(refMs);
  const tithi = Math.floor(elong / 12) % 30;
  const moonLon = siderealLongitude("Moon", refMs);

  return {
    refMs,
    dayStartMs,
    dayEndMs,
    date: civil.toISOString().slice(0, 10),
    day: civil.getUTCDate(),
    weekday: civil.getUTCDay(),
    tithi,
    paksha: tithi < 15 ? "shukla" : "krishna",
    nakshatra: nakshatraOf(moonLon),
    moonSign: Math.floor(moonLon / 30) % 12,
    elongation: elong,
    sunSign: sunSignAt(refMs),
    sunriseMs,
    sunsetMs,
    lunarMonth: 0, // filled in the post-pass below
    adhika: false,
    coveredTithis: [],
    festivals: [],
    isPurnima: tithi === 14,
    isAmavasya: tithi === 29,
    isEkadashi: tithi === 10 || tithi === 25,
  };
}

/** Exact interval of a tithi (0–29) within the lunation starting at `newMoonMs` */
function tithiInterval(tithi: number, newMoonMs: number): [number, number] | null {
  const from = tithi === 0 ? newMoonMs : SearchMoonPhase(tithi * 12, new Date(newMoonMs), 32)?.date.getTime();
  if (from === undefined) return null;
  const to = SearchMoonPhase(((tithi + 1) * 12) % 360, new Date(from + 3600 * 1000), 3)?.date.getTime();
  return to === undefined ? null : [from, to];
}

type Moment = "moonrise" | "madhyahna" | "aparahna" | "pradosh" | "nishita";

const sunsetOf = (d: CalendarDayInfo) => d.sunsetMs ?? d.dayStartMs + 18 * 3600 * 1000;

/** The instant at which a festival rule reads the tithi on grid day `i` */
function observationMs(
  moment: Moment,
  days: CalendarDayInfo[],
  i: number,
  latitude: number,
  longitude: number
): number {
  const d = days[i];
  const set = sunsetOf(d);
  if (moment === "moonrise") {
    return (
      riseSetAfter("Moon", 1, d.dayStartMs + 12 * 3600 * 1000, latitude, longitude, 1) ??
      set + 2 * 3600 * 1000
    );
  }
  // middle of the 3rd (madhyahna) or 4th (aparahna) fifth of the daylight
  if (moment === "madhyahna") return d.refMs + (set - d.refMs) * 0.5;
  if (moment === "aparahna") return d.refMs + (set - d.refMs) * 0.7;
  const nextRise = days[i + 1]?.sunriseMs ?? d.dayEndMs + 6 * 3600 * 1000;
  // pradosh: middle of the first fifth of the night; nishita: mid-night
  return set + (nextRise - set) / (moment === "pradosh" ? 10 : 2);
}

/**
 * The one day of the grid on which a tithi falls at its moment: the first day
 * whose observation moment lies inside the tithi, else (the tithi slips
 * between two such moments) the day whose moment comes closest to it.
 */
function observanceDay(
  [from, to]: [number, number],
  moment: Moment,
  days: CalendarDayInfo[],
  latitude: number,
  longitude: number
): number | undefined {
  let best: number | undefined;
  let bestGap = Infinity;
  for (let i = 0; i < days.length; i++) {
    const d = days[i];
    if (d.dayStartMs < from - 2 * DAY_MS || d.dayStartMs > to + DAY_MS) continue;
    const at = observationMs(moment, days, i, latitude, longitude);
    if (at >= from && at < to) return i;
    const gap = at < from ? from - at : at - to;
    if (gap < bestGap) {
      bestGap = gap;
      best = i;
    }
  }
  return best;
}

/**
 * When the Bhadra (Vishti karana) of a tithi ends. Karana `k` of the lunar
 * month spans the 6° of elongation from k × 6.
 */
function bhadraEnd(tithi: number, from: number): number | undefined {
  const k = [tithi * 2, tithi * 2 + 1].find((n) => karanaName(n) === "Vishti");
  if (k === undefined) return undefined;
  return SearchMoonPhase(((k + 1) * 6) % 360, new Date(from), 2)?.date.getTime();
}

/** Whether the Moon is in Rohini at any point of a short interval */
function rohiniWithin(from: number, to: number): boolean {
  // the Moon takes about a day per nakshatra, so hourly steps cannot miss it
  for (let t = from; t < to; t += 3600 * 1000) {
    if (nakshatraOf(siderealLongitude("Moon", t)) === 3) return true;
  }
  return nakshatraOf(siderealLongitude("Moon", to)) === 3;
}

/** The grid day on which a timed festival of this lunation is kept */
function festivalDay(
  rule: Exclude<TimeRule, "nextDay">,
  tithi: number,
  newMoonMs: number,
  days: CalendarDayInfo[],
  latitude: number,
  longitude: number
): number | undefined {
  const span = tithiInterval(tithi, newMoonMs);
  if (!span) return undefined;
  const [from, to] = span;
  const at = (moment: Moment, i: number) => observationMs(moment, days, i, latitude, longitude);
  const within = (t: number) => t >= from && t < to;
  const on = (moment: Moment) => observanceDay(span, moment, days, latitude, longitude);

  switch (rule) {
    case "ramNavami": {
      // A Navami still running when the next madhyahna opens is kept then: the
      // earlier day, which begins in Ashtami, is passed over.
      const i = on("madhyahna");
      const next = i === undefined ? undefined : days[i + 1];
      return next && to > next.refMs + (sunsetOf(next) - next.refMs) * 0.4 ? i! + 1 : i;
    }

    case "janmashtami": {
      const i = on("nishita");
      const next = i === undefined ? undefined : days[i + 1];
      if (i === undefined || !next) return i;
      // Smarta rule: without Rohini at the first midnight, a following day that
      // opens in Ashtami and meets Rohini while it lasts takes the festival.
      const midnight = at("nishita", i);
      if (within(midnight) && rohiniWithin(midnight, midnight)) return i;
      return within(next.refMs) && rohiniWithin(next.refMs, to) ? i + 1 : i;
    }

    case "rakhi":
    case "akshaya": {
      // The day whose sunrise leaves the tithi three muhurtas (a fifth of the
      // daylight). For Rakhi this also clears Bhadra, the first half of Purnima.
      const i = days.findIndex(
        (d) => within(d.refMs) && to - d.refMs >= (sunsetOf(d) - d.refMs) / 5
      );
      return i >= 0 ? i : on(rule === "rakhi" ? "pradosh" : "madhyahna");
    }

    case "purvahna": {
      const i = days.findIndex((d, n) => to > d.refMs && from < at("madhyahna", n));
      return i >= 0 ? i : undefined;
    }

    case "vat": {
      // 18 ghatis of 24 minutes
      const i = days.findIndex((d) => to > d.refMs && from < d.refMs + 18 * 24 * 60_000);
      return i >= 0 ? i : undefined;
    }

    case "ekadashi": {
      // the day whose sunrise is in Ekadashi, or on which a short one begins
      let i = days.findIndex((d) => within(d.refMs));
      if (i < 0) {
        i = days.findIndex((d, n) => d.refMs < from && from < (days[n + 1]?.refMs ?? 0));
        return i >= 0 ? i : undefined;
      }
      // Smarta rule: the fast is broken in Dwadashi. If that is over before the
      // next sunrise, the fast moves back to the Dashami-viddha day.
      const dwadashi = tithiInterval(tithi + 1, newMoonMs);
      const next = days[i + 1];
      return i > 0 && next && dwadashi && next.refMs >= dwadashi[1] ? i - 1 : i;
    }

    case "diwali": {
      const i = on("pradosh");
      const next = i === undefined ? undefined : days[i + 1];
      return next && to >= sunsetOf(next) + 24 * 60_000 ? i! + 1 : i;
    }

    case "holika": {
      const i = on("pradosh");
      const next = i === undefined ? undefined : days[i + 1];
      if (i === undefined || !next) return i;
      if (within(at("pradosh", i + 1))) return i + 1;
      // Bhadra past midnight leaves no clear hour on the first night. The
      // second evening takes it when Purnima lasts 3.5 of that day's 4 prahars
      // and the following Pratipada is longer than the Purnima.
      const clear = bhadraEnd(tithi, from);
      if (clear === undefined || clear <= at("nishita", i)) return i;
      if (to < next.refMs + ((sunsetOf(next) - next.refMs) * 7) / 8) return i;
      const pratipada = tithiInterval(tithi + 1, newMoonMs);
      return pratipada && pratipada[1] - pratipada[0] > to - from ? i + 1 : i;
    }

    default:
      return on(rule);
  }
}

/** UTC ms at which the Sun enters its new sign between two instants */
function ingressBetween(lo: number, hi: number): number {
  const target = sunSignAt(hi);
  while (hi - lo > 30_000) {
    const mid = (lo + hi) / 2;
    if (sunSignAt(mid) === target) hi = mid;
    else lo = mid;
  }
  return Math.round(hi);
}

const MONTH_CACHE_SIZE = 48;
const monthCache = new Map<string, CalendarDayInfo[]>();

/**
 * Build the panchang data for every day of a Gregorian month.
 * `timeZone` is the IANA zone whose civil days are listed ("" = device zone).
 */
export function buildMonthCalendar(
  year: number,
  month: number, // 0–11
  latitude: number,
  longitude: number,
  timeZone: string
): CalendarDayInfo[] {
  const zone = zoneName(timeZone);
  const key = `${year}-${month}|${latitude}|${longitude}|${zone}`;
  let days = monthCache.get(key);
  if (days) monthCache.delete(key); // re-inserted below as most recent
  else days = computeMonth(year, month, latitude, longitude, zone);
  monthCache.set(key, days);
  if (monthCache.size > MONTH_CACHE_SIZE) monthCache.delete(monthCache.keys().next().value!);
  return days.slice();
}

function computeMonth(
  year: number,
  month: number,
  latitude: number,
  longitude: number,
  zone: string
): CalendarDayInfo[] {
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const grid: CalendarDayInfo[] = [];
  let midnight = civilMidnight(year, month + 1, 1, zone, -PAD_DAYS);
  for (let off = -PAD_DAYS; off < daysInMonth + PAD_DAYS; off++) {
    const next = civilMidnight(year, month + 1, 1, zone, off + 1);
    grid.push(buildDay(year, month, off, latitude, longitude, midnight, next));
    midnight = next;
  }

  // Sankranti: a day owns the ingress falling after the previous sunset and up
  // to its own, so one occurring after sunset belongs to the next day. Mesha
  // is the exception: before midnight it stays with the day that is ending.
  const cutoff = (d: CalendarDayInfo) => d.sunsetMs ?? d.dayStartMs + 18 * 3600 * 1000;
  let prevSign = sunSignAt(cutoff(grid[0]));
  for (let i = 1; i < grid.length; i++) {
    const sign = sunSignAt(cutoff(grid[i]));
    if (sign !== prevSign) {
      const at = ingressBetween(cutoff(grid[i - 1]), cutoff(grid[i]));
      const owner = sign === 0 && at < grid[i - 1].dayEndMs ? grid[i - 1] : grid[i];
      owner.sankrantiSign = sign;
      owner.sankrantiMs = at;
    }
    prevSign = sign;
  }

  // Special-day badges must use the tithis COVERED between this sunrise and
  // the next — a tithi that begins after sunrise and ends before the next
  // sunrise (kshaya) would otherwise never be marked (e.g. Amavasya
  // 9 Feb 2024, which never prevailed at a Delhi sunrise).
  for (let i = 0; i < grid.length; i++) {
    const cur = grid[i];
    const nextTithi =
      i + 1 < grid.length
        ? grid[i + 1].tithi
        : Math.floor(elongationAt(cur.refMs + DAY_MS) / 12) % 30;
    const covered: number[] = [cur.tithi];
    let t = cur.tithi;
    let guard = 0;
    while (t !== nextTithi && guard < 3) {
      t = (t + 1) % 30;
      if (t !== nextTithi) covered.push(t);
      guard++;
    }
    cur.coveredTithis = covered;
    cur.isPurnima = covered.includes(14);
    cur.isAmavasya = covered.includes(29);
    cur.isEkadashi = covered.includes(10) || covered.includes(25);
  }

  // Amanta lunar month per day, from the month running at the day's
  // sunrise — exact new-moon boundaries, Adhika months detected.
  const monthOf = lunarMonthResolver();
  const lunations = new Map<number, LunarMonthInfo>();
  for (const d of grid) {
    const info = monthOf(d.refMs);
    lunations.set(info.startMs, info);
    d.lunarMonth = info.index;
    d.adhika = info.adhika;
  }

  // Timed festivals: exactly one day per lunation
  const timed = new Map<number, Set<number>>(); // grid index → festival indexes
  const mark = (i: number, f: number) => {
    if (!timed.has(i)) timed.set(i, new Set());
    timed.get(i)!.add(f);
  };
  for (const m of lunations.values()) {
    if (m.adhika) continue;
    FESTIVALS.forEach((f, n) => {
      if (f.month !== m.index || !f.rule || f.rule === "nextDay") return;
      const i = festivalDay(f.rule, f.tithi, m.startMs, grid, latitude, longitude);
      if (i === undefined) return;
      mark(i, n);
      if (FESTIVALS[n + 1]?.rule === "nextDay") mark(i + 1, n + 1);
    });
  }

  // Nothing is kept in an Adhika month, bar the festivals marked inAdhika,
  // which the Nija month that follows then skips.
  const keptIn = (f: (typeof FESTIVALS)[number], m: LunarMonthInfo) => {
    if (!f.inAdhika) return !m.adhika;
    if (m.adhika) return true;
    const before = monthOf(m.startMs - DAY_MS);
    return !(before.adhika && before.index === m.index);
  };

  // Sunrise festivals match the tithis covered from this sunrise. Each tithi is
  // looked up in the lunar month it actually belongs to, and nothing is
  // celebrated in an Adhika month (festivals move to the Nija month) unless
  // keptIn says so.
  for (let i = 0; i < grid.length; i++) {
    const d = grid[i];
    const nextRef = i + 1 < grid.length ? grid[i + 1].refMs : d.refMs + DAY_MS;
    const monthFor = (t: number) => (t >= d.tithi ? monthOf(d.refMs) : monthOf(nextRef));

    FESTIVALS.forEach((f, n) => {
      let matched = false;
      if (f.rule) {
        matched = timed.get(i)?.has(n) ?? false;
      } else if (d.coveredTithis.includes(f.tithi)) {
        const m = monthFor(f.tithi);
        matched = f.month === m.index && keptIn(f, m);
        // a festival tithi spanning two sunrises is kept on the first day only
        if (matched && i > 0 && grid[i - 1].festivals.some((x) => x.en === f.en)) matched = false;
      }
      if (matched) d.festivals.push({ en: f.en, hi: f.hi });
    });
    if (d.sankrantiSign !== undefined && SANKRANTI_FESTIVALS[d.sankrantiSign]) {
      d.festivals.push(SANKRANTI_FESTIVALS[d.sankrantiSign]);
    }
  }

  return grid.slice(PAD_DAYS, PAD_DAYS + daysInMonth);
}

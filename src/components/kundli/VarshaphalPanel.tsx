"use client";

// Varshaphal tab: the Tajika annual chart in plain language first, the
// working behind it folded away.

import { useMemo, useState } from "react";
import type { Kundli } from "@/lib/astro/types";
import {
  varshaphal,
  varshaYearAt,
  type AreaFactor,
  type AreaSummary,
  type Office,
  type SahamKey,
  type TajikaYoga,
  type TajikaYogaType,
  type YearLordReason,
} from "@/lib/astro/varshaphal";
import { NorthIndianChart } from "@/components/charts/NorthIndianChart";
import { Segmented } from "@/components/ui";
import { fmtDegInSign, planetName, signName } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useNow } from "@/lib/useNow";

type Pair = [en: string, hi: string];

const LORD_THEME: Record<string, Pair> = {
  Sun: ["authority, recognition, dealings with seniors and government", "अधिकार, पहचान, वरिष्ठों और सरकार से जुड़े काम"],
  Moon: ["the mind, home, mother, travel and dealings with people", "मन, घर, माता, यात्रा और लोगों से व्यवहार"],
  Mars: ["action, courage, property, competition and disputes", "कर्म, साहस, संपत्ति, प्रतियोगिता और विवाद"],
  Mercury: ["study, writing, trade, accounts and communication", "पढ़ाई, लेखन, व्यापार, हिसाब और संवाद"],
  Jupiter: ["learning, guidance, children, savings and good counsel", "ज्ञान, मार्गदर्शन, संतान, बचत और अच्छी सलाह"],
  Venus: ["relationships, comforts, art, vehicles and enjoyment", "संबंध, सुख-सुविधा, कला, वाहन और आनंद"],
  Saturn: ["duty, steady work, patience, service and long-term matters", "कर्तव्य, निरंतर परिश्रम, धैर्य, सेवा और लंबे काम"],
  Rahu: ["new and unfamiliar ground, foreign links, sudden turns", "नए और अनजान क्षेत्र, विदेश से जुड़ाव, अचानक मोड़"],
  Ketu: ["detachment, research, spiritual practice, endings", "विरक्ति, शोध, साधना, समापन"],
};

/** What the muntha's house brings; 9–11 are best, 4, 6, 7, 8, 12 need care */
const MUNTHA_HOUSE: Pair[] = [
  ["Health, standing and personal effort come forward. Results follow your own initiative.", "स्वास्थ्य, प्रतिष्ठा और निजी प्रयास आगे रहते हैं। अपनी पहल से फल मिलता है।"],
  ["Money and family get attention. Earnings grow through steady effort.", "धन और परिवार पर ध्यान रहता है। लगातार प्रयास से आय बढ़ती है।"],
  ["Courage, siblings and short journeys. Bold, well-planned effort pays.", "साहस, भाई-बहन और छोटी यात्राएँ। सोच-समझकर किया साहसी प्रयास फल देता है।"],
  ["Home and peace of mind need care. Avoid hasty moves over property or residence.", "घर और मन की शांति का ध्यान रखें। संपत्ति या निवास पर जल्दबाज़ी न करें।"],
  ["Study, children and ideas do well with effort.", "पढ़ाई, संतान और नए विचार प्रयास से अच्छे चलते हैं।"],
  ["Health, debts and opposition need watching. Keep routines and paperwork in order.", "स्वास्थ्य, कर्ज़ और विरोध पर नज़र रखें। दिनचर्या और काग़ज़ात ठीक रखें।"],
  ["Partnership and travel need patience. Talk things through before agreeing.", "साझेदारी और यात्रा में धैर्य रखें। सहमति से पहले खुलकर बात करें।"],
  ["A demanding placement. Take fewer risks and look after health and savings.", "कठिन स्थान। जोखिम कम लें और स्वास्थ्य व बचत सँभालें।"],
  ["A fortunate placement: luck, teachers, long journeys and good causes help you.", "शुभ स्थान: भाग्य, गुरु, लंबी यात्राएँ और शुभ काम साथ देते हैं।"],
  ["A strong placement for career, responsibility and recognition.", "करियर, ज़िम्मेदारी और पहचान के लिए मज़बूत स्थान।"],
  ["A rewarding placement: gains, friends and fulfilled plans.", "फलदायी स्थान: लाभ, मित्र और योजनाओं की पूर्ति।"],
  ["Expenses and distance run higher. Budget and rest properly.", "ख़र्च और दूरी बढ़ सकती है। बजट बनाएँ और पर्याप्त आराम करें।"],
];

const HOUSE_AREA: Record<number, Pair> = {
  1: ["Self and health", "स्वयं और स्वास्थ्य"],
  2: ["Money and family", "धन और परिवार"],
  4: ["Home and property", "घर और संपत्ति"],
  5: ["Study and children", "पढ़ाई और संतान"],
  7: ["Marriage and partnership", "विवाह और साझेदारी"],
  9: ["Fortune and travel", "भाग्य और यात्रा"],
  10: ["Career", "करियर"],
  11: ["Gains and friends", "लाभ और मित्र"],
};

const FACTOR: Record<AreaFactor, Pair> = {
  yearLordHere: ["the year lord sits here", "वर्षेश इसी भाव में है"],
  yearLordRules: ["the year lord rules this area", "वर्षेश इस भाव का स्वामी है"],
  munthaHere: ["the muntha is here", "मुंथा इसी भाव में है"],
  lordGoodHouse: ["its lord is well placed", "भावेश अच्छे स्थान पर है"],
  lordHardHouse: ["its lord is in a difficult house (6, 8 or 12)", "भावेश कठिन भाव (6, 8 या 12) में है"],
  lordStrong: ["its lord is strong", "भावेश बलवान है"],
  lordWeak: ["its lord is weak", "भावेश कमज़ोर है"],
  lordCombust: ["its lord is combust", "भावेश अस्त है"],
  lordIthasala: ["its lord is applying to the lagna lord", "भावेश का लग्नेश से इत्थशाल है"],
  lordIshrafa: ["its lord is moving away from the lagna lord", "भावेश का लग्नेश से ईसराफ है"],
};

const GRADE: Record<string, Pair> = {
  weak: ["low strength", "अल्प बल"],
  middling: ["medium strength", "मध्यम बल"],
  full: ["full strength", "पूर्ण बल"],
};

const REASON: Record<YearLordReason, Pair> = {
  strongest: [
    "Strongest of the five office bearers that aspects the annual ascendant.",
    "पाँच अधिकारियों में से वर्ष लग्न को देखने वाला सबसे बलवान ग्रह।",
  ],
  noneAspect: [
    "No office bearer aspects the annual ascendant, so the muntha lord takes the year.",
    "कोई अधिकारी वर्ष लग्न को नहीं देखता, इसलिए मुंथेश वर्षेश है।",
  ],
  moonIthasala: [
    "The Moon qualified, so the planet it is applying to takes the year.",
    "चंद्र योग्य था, इसलिए उससे इत्थशाल करने वाला ग्रह वर्षेश है।",
  ],
  moonSignLord: [
    "The Moon qualified with no applying planet, so the lord of its sign takes the year.",
    "चंद्र योग्य था पर कोई इत्थशाल नहीं, इसलिए चंद्र राशि का स्वामी वर्षेश है।",
  ],
};

const OFFICE: Record<Office, Pair> = {
  muntha: ["Muntha lord", "मुंथेश"],
  annualLagna: ["Annual ascendant lord", "वर्ष लग्नेश"],
  triRashi: ["Triplicity lord", "त्रिराशिपति"],
  dayNight: ["Day or night lord", "दिन-रात्रि पति"],
  natalLagna: ["Birth ascendant lord", "जन्म लग्नेश"],
};

const YOGA: Record<TajikaYogaType, { name: Pair; means: Pair }> = {
  ithasala: { name: ["Ithasala", "इत्थशाल"], means: ["applying: the matter tends to come through", "मिलन की ओर: कार्य बनने की प्रवृत्ति"] },
  ishrafa: { name: ["Ishrafa", "ईसराफ"], means: ["separating: the chance is passing", "अलगाव: अवसर निकल रहा है"] },
  nakta: { name: ["Nakta", "नक्त"], means: ["helped through a quicker go-between", "तेज़ मध्यस्थ के सहारे कार्य"] },
  yamaya: { name: ["Yamaya", "यमया"], means: ["helped through a senior go-between", "वरिष्ठ मध्यस्थ के सहारे कार्य"] },
  manau: { name: ["Manau", "मणऊ"], means: ["Mars or Saturn obstructs an applying link", "मंगल या शनि इत्थशाल में बाधा डालते हैं"] },
  kamboola: { name: ["Kamboola", "कम्बूल"], means: ["the Moon supports an applying link", "चंद्र इत्थशाल को बल देता है"] },
};

const SAHAM: Record<SahamKey, Pair> = {
  punya: ["Punya (fortune)", "पुण्य सहम"],
  vidya: ["Vidya (learning)", "विद्या सहम"],
  vivaha: ["Vivaha (marriage)", "विवाह सहम"],
  karma: ["Karma (work)", "कर्म सहम"],
  putra: ["Putra (children)", "पुत्र सहम"],
  roga: ["Roga (illness)", "रोग सहम"],
};

export function VarshaphalPanel({
  kundli,
  place,
  timezone,
}: {
  kundli: Kundli;
  place?: { latitude: number; longitude: number; place: string };
  timezone: string;
}) {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const T = (p: Pair) => L(p[0], p[1]);
  const pn = (id: Parameters<typeof planetName>[0]) => planetName(id, lang);

  const now = useNow();
  const birthYear = Number(kundli.birth.localDateTime.slice(0, 4));
  const current = useMemo(() => varshaYearAt(kundli, now), [kundli, now]);
  const [picked, setPicked] = useState<number | null>(null);
  const [castFor, setCastFor] = useState<"birth" | "current">("birth");
  const year = Math.max(birthYear, picked ?? current);
  const here = castFor === "current" ? place : undefined;
  const latitude = here?.latitude;
  const longitude = here?.longitude;
  const v = useMemo(
    () =>
      varshaphal(
        kundli,
        year,
        latitude === undefined || longitude === undefined ? undefined : { latitude, longitude }
      ),
    [kundli, year, latitude, longitude]
  );

  const dateFmt = useMemo(() => {
    const locale = lang === "hi" ? "hi-IN" : "en-IN";
    const timeZone = timezone || kundli.birth.timezone;
    const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone });
    const full = new Intl.DateTimeFormat(locale, {
      day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone,
    });
    return { day: (ms: number) => day.format(ms), full: (ms: number) => full.format(ms) };
  }, [lang, timezone, kundli]);

  const verdict = (a: AreaSummary): { label: string; cls: string } => {
    const score = a.supports.length - a.strains.length;
    if (score >= 1) return { label: L("Supported", "अनुकूल"), cls: "text-(--color-good)" };
    if (score < 0) return { label: L("Needs care", "सावधानी"), cls: "text-(--color-caution)" };
    return { label: L("Mixed", "मिश्रित"), cls: "text-(--color-mixed)" };
  };

  const yogaText = (y: TajikaYoga) =>
    `${pn(y.planets[0])} ${L("and", "और")} ${pn(y.planets[1])}` +
    (y.via ? ` (${L("through", "माध्यम")} ${pn(y.via)})` : "") +
    ` · ${L("houses", "भाव")} ${y.houses.join(", ")}`;

  const lord = v.yearLord;
  const munthaLord = v.muntha.lordCondition;
  const stepper = "btn min-h-11 flex-1";

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center gap-2">
        <div className="flex w-full gap-2 sm:w-auto sm:min-w-80">
          <button type="button" className={stepper} disabled={year <= birthYear} onClick={() => setPicked(year - 1)}>
            {L("Previous", "पिछला")}
          </button>
          <button
            type="button"
            className={`${stepper} ${year === current ? "btn-primary" : ""}`}
            aria-pressed={year === current}
            onClick={() => setPicked(null)}
          >
            {L("Current", "वर्तमान")}
          </button>
          <button type="button" className={stepper} disabled={year >= birthYear + 120} onClick={() => setPicked(year + 1)}>
            {L("Next", "अगला")}
          </button>
        </div>
        {place && (
          <Segmented
            label={L("Cast the chart for", "कुंडली का स्थान")}
            value={castFor}
            onChange={setCastFor}
            options={[
              { value: "birth", label: L("Birth place", "जन्म स्थान") },
              { value: "current", label: place.place || L("Current place", "वर्तमान स्थान") },
            ]}
          />
        )}
      </div>

      <section className="card space-y-3 p-4" aria-live="polite">
        <h2 className="text-base font-semibold text-(--color-gold-soft)">
          {L(`Your year ${v.year}–${v.year + 1}`, `आपका वर्ष ${v.year}–${v.year + 1}`)}
        </h2>
        <p className="text-sm text-(--color-ink-soft)">
          {L(
            `Starts ${dateFmt.full(v.start)}, when the Sun returns to its birth position, and runs until ${dateFmt.day(v.end)}. Completed years: ${v.completedYears}.`,
            `${dateFmt.full(v.start)} से आरंभ, जब सूर्य जन्म के स्थान पर लौटता है, और ${dateFmt.day(v.end)} तक। पूर्ण वर्ष: ${v.completedYears}।`
          )}
        </p>
        <div>
          <h3 className="font-semibold">
            {L("Year lord", "वर्षेश")}: <span className="accent-text">{pn(lord.planet)}</span>
          </h3>
          <p className="text-sm">
            {L("The year turns around", "वर्ष का केंद्र")}: {T(LORD_THEME[lord.planet])}.{" "}
            {lord.bala.grade === "full"
              ? L("It is strong, so these come more easily.", "यह बलवान है, इसलिए ये विषय सहज रहते हैं।")
              : lord.bala.grade === "middling"
                ? L("It has medium strength, so results follow effort.", "इसका बल मध्यम है, इसलिए फल प्रयास से मिलता है।")
                : L("It has low strength, so go patiently with these.", "इसका बल कम है, इसलिए इन विषयों में धैर्य रखें।")}
          </p>
        </div>
        <div>
          <h3 className="font-semibold">
            {L("Muntha in house", "मुंथा भाव")} {v.muntha.house} · {signName(v.muntha.sign, lang)}
          </h3>
          <p className="text-sm">{T(MUNTHA_HOUSE[v.muntha.house - 1])}</p>
          <p className="mt-1 text-sm text-(--color-ink-soft)">
            {L("Muntha lord", "मुंथेश")} {pn(v.muntha.lord)}: {L("house", "भाव")} {munthaLord.house},{" "}
            {signName(munthaLord.sign, lang)}, {T(GRADE[munthaLord.bala.grade])}
            {munthaLord.combust && `, ${L("combust", "अस्त")}`}
            {munthaLord.retrograde && `, ${L("retrograde", "वक्री")}`}
          </p>
        </div>
      </section>

      <section className="card p-4">
        <h2 className="mb-2 text-base font-semibold text-(--color-gold-soft)">
          {L("Areas of life this year", "इस वर्ष जीवन के क्षेत्र")}
        </h2>
        <ul className="divide-y divide-(--color-line)">
          {v.areas.map((a) => {
            const r = verdict(a);
            const facts = [...a.supports, ...a.strains].map((f) => T(FACTOR[f]));
            return (
              <li key={a.house} className="py-2">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{T(HOUSE_AREA[a.house])}</span>
                  <span className={`shrink-0 text-sm font-semibold ${r.cls}`}>{r.label}</span>
                </div>
                <p className="text-xs text-(--color-ink-soft)">
                  {L("House", "भाव")} {a.house}, {L("lord", "स्वामी")} {pn(a.lord)} {L("in house", "भाव")} {a.lordHouse}
                  {facts.length > 0 && `: ${facts.join("; ")}`}
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card p-4">
        <h2 className="text-base font-semibold text-(--color-gold-soft)">{L("Periods of the year", "वर्ष की दशाएँ")}</h2>
        <p className="mb-2 text-xs text-(--color-ink-soft)">
          {L("Mudda dasha: each planet takes its turn.", "मुद्दा दशा: हर ग्रह की अपनी बारी।")}
        </p>
        <ol className="space-y-1">
          {v.mudda.map((p) => {
            const active = now >= p.start && now < p.end;
            return (
              <li
                key={p.start}
                aria-current={active ? "date" : undefined}
                className={`rounded-lg border px-3 py-2 ${active ? "accent-bg accent-border" : "border-transparent"}`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-medium">
                    {pn(p.lord)}
                    {active && <span className="accent-text ml-2 text-xs font-semibold">{L("Now", "अभी")}</span>}
                  </span>
                  <span className="text-sm">
                    {dateFmt.day(p.start)} – {dateFmt.day(p.end)}
                  </span>
                </div>
                <p className="text-xs text-(--color-ink-soft)">{T(LORD_THEME[p.lord])}</p>
              </li>
            );
          })}
        </ol>
      </section>

      <NorthIndianChart chart={v.chart} lagnaSign={v.lagna.sign} title={L("Annual chart", "वर्ष कुंडली")} />
      <p className="text-xs text-(--color-ink-soft)">
        {L("Ascendant", "लग्न")} {signName(v.lagna.sign, lang)} {fmtDegInSign(v.lagna.degInSign)} ·{" "}
        {here ? place!.place : kundli.birth.place} ·{" "}
        {v.isDay ? L("year begins by day", "वर्ष प्रवेश दिन में") : L("year begins by night", "वर्ष प्रवेश रात में")}
      </p>

      <details className="card px-4">
        <summary className="min-h-11 py-2 font-semibold">{L("Tajika yogas", "ताजिक योग")}</summary>
        <div className="pb-4">
          {v.yogas.length === 0 ? (
            <p className="text-sm">{L("None of the supported yogas form this year.", "इस वर्ष जाँचे गए योगों में से कोई नहीं बनता।")}</p>
          ) : (
            <ul className="space-y-2">
              {v.yogas.map((y) => (
                <li key={`${y.type}-${y.planets.join()}-${y.via ?? ""}`} className="text-sm">
                  <span className="font-medium">{T(YOGA[y.type].name)}</span>
                  {y.exact && ` (${L("exact", "पूर्ण")})`}: {T(YOGA[y.type].means)}
                  <span className="block text-xs text-(--color-ink-soft)">{yogaText(y)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-(--color-ink-soft)">
            {L(
              "Checked between the annual ascendant lord and each other house lord. Only six of the sixteen yogas are covered.",
              "वर्ष लग्नेश और अन्य भावेशों के बीच जाँचे गए। सोलह में से केवल छह योग शामिल हैं।"
            )}
          </p>
        </div>
      </details>

      <details className="card px-4">
        <summary className="min-h-11 py-2 font-semibold">{L("Sahams (sensitive points)", "सहम (संवेदनशील बिंदु)")}</summary>
        <ul className="divide-y divide-(--color-line) pb-3">
          {v.sahams.map((s) => (
            <li key={s.key} className="py-2 text-sm">
              <div className="flex flex-wrap justify-between gap-x-3">
                <span className="font-medium">{T(SAHAM[s.key])}</span>
                <span>
                  {signName(s.sign, lang)} {fmtDegInSign(s.degInSign)}
                </span>
              </div>
              <p className="text-xs text-(--color-ink-soft)">
                {L("House", "भाव")} {s.house} · {L("lord", "स्वामी")} {pn(s.lord)} {L("in house", "भाव")} {s.lordHouse}
              </p>
            </li>
          ))}
        </ul>
      </details>

      <details className="card px-4">
        <summary className="min-h-11 py-2 font-semibold">{L("How the year lord was chosen", "वर्षेश कैसे चुना गया")}</summary>
        <div className="pb-4">
          <p className="mb-2 text-sm">{T(REASON[lord.reason])}</p>
          <ul className="divide-y divide-(--color-line)">
            {v.officeBearers.map((b) => (
              <li key={b.office} className="flex flex-wrap justify-between gap-x-3 py-2 text-sm">
                <span>
                  {T(OFFICE[b.office])}: <span className="font-medium">{pn(b.planet)}</span>
                </span>
                <span className="text-(--color-ink-soft)">
                  {b.bala.total.toFixed(2)} / 20 ·{" "}
                  {b.aspect ? L("aspects the ascendant", "लग्न को देखता है") : L("no aspect", "दृष्टि नहीं")}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-(--color-ink-soft)">
            {L(
              "Strength is the five-fold Tajika score (pancha-vargiya bala). Schools differ on some of these rules.",
              "बल पंचवर्गीय बल है। इनमें से कुछ नियमों पर मतभेद है।"
            )}
          </p>
        </div>
      </details>
    </div>
  );
}

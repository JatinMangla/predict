"use client";

import { useMemo } from "react";
import type { Kundli, PlanetId } from "@/lib/astro/types";
import { KP_AREA_HOUSES, cuspalPromise, kpChart, type KpPoint, type KpVerdict } from "@/lib/astro/kp";
import { CATEGORIES } from "@/lib/interpret/categories";
import { useI18n } from "@/lib/i18n";
import { fmtDegInSign, planetName, signName } from "@/lib/format";

const VERDICT: Record<KpVerdict, { en: string; hi: string; tone: string }> = {
  promised: { en: "Promised", hi: "योग है", tone: "text-(--color-good)" },
  partly: { en: "Partly", hi: "आंशिक", tone: "text-(--color-mixed)" },
  "not-shown": { en: "Not shown", hi: "संकेत नहीं", tone: "text-(--color-caution)" },
};

const TH = "px-3 py-2 font-normal";
const TD = "px-3 py-2";
const HEAD_ROW = "border-b border-(--color-line) text-left text-(--color-ink-soft)";
const ROW = "border-b border-(--color-line)/50 last:border-0";
const SUMMARY = "min-h-11 px-4 py-3 text-sm font-semibold";

export function KpPanel({ kundli }: { kundli: Kundli }) {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const chart = useMemo(() => kpChart(kundli), [kundli]);

  if (!chart.available) {
    return (
      <div className="card p-4 text-sm">
        {L(
          "KP houses cannot be worked out for a birth place this close to the poles, because some signs never rise there. The main chart is not affected.",
          "ध्रुवों के इतने निकट के जन्म स्थान के लिए केपी भाव नहीं निकाले जा सकते, क्योंकि वहाँ कुछ राशियाँ कभी उदय नहीं होतीं। मुख्य कुंडली पर इसका असर नहीं है।"
        )}
      </div>
    );
  }

  const name = (p: PlanetId) => planetName(p, lang);
  const names = (list: PlanetId[]) => list.map(name).join(", ") || "—";
  const nums = (list: number[]) => list.join(", ") || "—";
  const position = (p: KpPoint) => `${signName(p.sign, lang)} ${fmtDegInSign(p.degInSign)}`;
  const lordHeads = (
    <>
      <th className={TH}>{L("Sign lord", "राशि स्वामी")}</th>
      <th className={TH}>{L("Star lord", "नक्षत्र स्वामी")}</th>
      <th className={TH}>{L("Sub lord", "उप स्वामी")}</th>
      <th className={TH}>{L("Sub-sub lord", "उप-उप स्वामी")}</th>
    </>
  );
  const lordCells = (p: KpPoint) => (
    <>
      <td className={TD}>{name(p.signLord)}</td>
      <td className={TD}>{name(p.starLord)}</td>
      <td className={`${TD} font-semibold`}>{name(p.subLord)}</td>
      <td className={TD}>{name(p.subSubLord)}</td>
    </>
  );

  return (
    <div className="space-y-4">
      <p className="text-sm text-(--color-ink-soft)">
        {L(
          "KP uses its own ayanamsa and houses of unequal size, so positions and house numbers can differ from your main chart.",
          "केपी पद्धति का अपना अयनांश और असमान आकार के भाव होते हैं, इसलिए ग्रहों की स्थिति और भाव संख्या मुख्य कुंडली से अलग हो सकती है।"
        )}
      </p>

      <section className="card p-4">
        <h2 className="mb-1 text-base font-semibold text-(--color-gold-soft)">
          {L("What KP says for each area of life", "जीवन के हर क्षेत्र पर केपी का मत")}
        </h2>
        <p className="mb-2 text-xs text-(--color-ink-soft)">
          {L(
            "A basic check of whether the chart holds the promise. It says nothing about when, and does not weigh opposing houses.",
            "यह केवल एक प्रारंभिक जाँच है कि कुंडली में योग है या नहीं। यह समय नहीं बताती और विरोधी भावों को नहीं तौलती।"
          )}
        </p>
        <ul className="divide-y divide-(--color-line)">
          {CATEGORIES.map((c) => {
            const result = cuspalPromise(chart, KP_AREA_HOUSES[c.key] ?? []);
            if (!result) return null;
            const v = VERDICT[result.verdict];
            const label =
              c.key === "family"
                ? L("Children", "संतान")
                : c.key === "obstacles"
                  ? L("Overcoming opposition", "विरोध पर विजय")
                  : c.label[lang];
            const sub = name(result.subLord);
            const wanted = nums(result.favourable);
            return (
              <li key={c.key} className="py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <h3 className="text-sm font-medium">{label}</h3>
                  <span className={`text-sm font-semibold ${v.tone}`}>{L(v.en, v.hi)}</span>
                </div>
                <p className="mt-1 text-xs text-(--color-ink-soft)">
                  {result.matched.length
                    ? L(
                        `The sub lord of house ${result.cusp} is ${sub}. It is linked to house ${nums(result.matched)} out of the helpful houses ${wanted}.`,
                        `भाव ${result.cusp} का उप स्वामी ${sub} है। सहायक भावों ${wanted} में से इसका संबंध भाव ${nums(result.matched)} से है।`
                      )
                    : L(
                        `The sub lord of house ${result.cusp} is ${sub}. It is not linked to any of the helpful houses ${wanted}.`,
                        `भाव ${result.cusp} का उप स्वामी ${sub} है। सहायक भावों ${wanted} में से किसी से भी इसका संबंध नहीं है।`
                      )}
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      <details className="card">
        <summary className={SUMMARY}>{L("House cusps", "भाव संधि (कस्प)")}</summary>
        <div className="scroll-x">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className={HEAD_ROW}>
                <th className={TH}>{L("House", "भाव")}</th>
                <th className={TH}>{L("Starts at", "आरंभ")}</th>
                {lordHeads}
              </tr>
            </thead>
            <tbody>
              {chart.cusps.map((c) => (
                <tr key={c.house} className={ROW}>
                  <td className={`${TD} font-medium`}>{c.house}</td>
                  <td className={`${TD} whitespace-nowrap`}>{position(c)}</td>
                  {lordCells(c)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <details className="card">
        <summary className={SUMMARY}>{L("Planets", "ग्रह")}</summary>
        <div className="scroll-x">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className={HEAD_ROW}>
                <th className={TH}>{L("Planet", "ग्रह")}</th>
                <th className={TH}>{L("Position", "स्थिति")}</th>
                <th className={TH}>{L("House", "भाव")}</th>
                {lordHeads}
                <th className={TH}>{L("Signifies houses", "सूचित भाव")}</th>
              </tr>
            </thead>
            <tbody>
              {chart.planets.map((p) => (
                <tr key={p.id} className={ROW}>
                  <td className={`${TD} font-medium`}>{name(p.id)}</td>
                  <td className={`${TD} whitespace-nowrap`}>{position(p)}</td>
                  <td className={TD}>{p.house}</td>
                  {lordCells(p)}
                  <td className={TD}>{nums(chart.planetSignifies[p.id].all)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <details className="card">
        <summary className={SUMMARY}>{L("Significators of each house", "हर भाव के कारक ग्रह")}</summary>
        <p className="px-4 pb-2 text-xs text-(--color-ink-soft)">
          {L(
            "Strongest first. A: planets in the star of those in the house. B: planets in the house. C: planets in the star of the house owner. D: the owner. Rahu and Ketu also stand in for their sign lord and the planets with them.",
            "सबसे बलवान पहले। A: भाव में स्थित ग्रहों के नक्षत्र वाले ग्रह। B: भाव में स्थित ग्रह। C: भावेश के नक्षत्र वाले ग्रह। D: भावेश। राहु और केतु अपने राशि स्वामी और साथ बैठे ग्रहों का भी फल देते हैं।"
          )}
        </p>
        <div className="scroll-x">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className={HEAD_ROW}>
                <th className={TH}>{L("House", "भाव")}</th>
                <th className={TH}>A</th>
                <th className={TH}>B</th>
                <th className={TH}>C</th>
                <th className={TH}>D</th>
              </tr>
            </thead>
            <tbody>
              {chart.significators.map((s) => (
                <tr key={s.house} className={ROW}>
                  <td className={`${TD} font-medium`}>{s.house}</td>
                  <td className={TD}>{names(s.A)}</td>
                  <td className={TD}>{names(s.B)}</td>
                  <td className={TD}>{names(s.C)}</td>
                  <td className={TD}>{names(s.D)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

"use client";

// What the second AI found. It compares facts with the chart; it cannot say
// whether a prediction will come true, and the note says so.

import type { AnswerCheck } from "@/lib/answerCheck";
import { Spinner } from "@/components/ui";
import { useL } from "./useL";

export type CheckState = AnswerCheck | "checking" | "unavailable";

export function AnswerCheckNote({ check }: { check?: CheckState }) {
  const L = useL();
  if (!check) return null;
  const box = "mt-3 border-t border-(--color-line) pt-3 text-sm";
  if (check === "checking") {
    return (
      <div className={box}>
        <Spinner label={L("A second AI is checking the facts…", "दूसरा AI तथ्यों की जाँच कर रहा है…")} />
      </div>
    );
  }
  if (check === "unavailable") {
    return (
      <p className={`${box} text-(--color-ink-soft)`}>
        {L("The second AI couldn't check this answer. Treat its chart details with care.", "दूसरा AI इस उत्तर की जाँच नहीं कर सका। कुंडली संबंधी विवरण सावधानी से लें।")}
      </p>
    );
  }
  const n = check.errors.length;
  return (
    <div className={box}>
      <p className={`font-semibold ${n ? "text-amber-300" : "text-emerald-300"}`}>
        {n
          ? L(
              `A second AI found ${n} ${n === 1 ? "mistake" : "mistakes"} in this answer`,
              `दूसरे AI को इस उत्तर में ${n} ${n === 1 ? "गलती मिली" : "गलतियाँ मिलीं"}`
            )
          : check.checked
            ? L(`A second AI checked ${check.checked} chart facts and found no mistakes`, `दूसरे AI ने कुंडली के ${check.checked} तथ्य जाँचे, कोई गलती नहीं मिली`)
            : L("A second AI found no mistakes", "दूसरे AI को कोई गलती नहीं मिली")}
      </p>
      {n > 0 && (
        <ul className="mt-2 space-y-2">
          {check.errors.map((e) => (
            <li key={e.quote} className="border-l-2 border-(--color-line) pl-3">
              <p className="text-(--color-ink-soft) line-through">{e.quote}</p>
              <p>{e.correction}</p>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-(--color-ink-soft)">
        {L(
          `${check.model} compared the facts with your chart. It can't confirm whether a prediction will come true.`,
          `${check.model} ने तथ्यों का मिलान आपकी कुंडली से किया। भविष्यवाणी सच होगी या नहीं, यह इससे सिद्ध नहीं होता।`
        )}
      </p>
    </div>
  );
}

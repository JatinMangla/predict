"use client";

// Delete a kundli, in two steps. The second names what goes with it, since
// there is no copy anywhere but a backup the user has made.

import { useEffect, useRef, useState } from "react";
import { db, deleteProfile } from "@/lib/db";
import { useI18n } from "@/lib/i18n";

export function DeleteProfile({ id, name, onDeleted }: { id: number; name: string; onDeleted?: () => void }) {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const [saved, setSaved] = useState<number | null>(null);
  const [state, setState] = useState<"idle" | "confirm" | "busy" | "failed">("idle");
  const cancel = useRef<HTMLButtonElement>(null);

  // Focus the safe choice, so a second Enter does not delete
  useEffect(() => {
    if (state === "confirm") cancel.current?.focus();
  }, [state]);

  const ask = async () => {
    const count = async () =>
      (await db.qaHistory.where("profileId").equals(id).count()) + (await db.readings.where("profileIds").equals(id).count()) +
      (await db.predictions.where("profileId").equals(id).count());
    setSaved(await count().catch(() => null));
    setState("confirm");
  };
  const remove = async () => {
    setState("busy");
    try {
      await deleteProfile(id);
      onDeleted?.();
    } catch {
      setState("failed");
    }
  };

  if (state === "idle") {
    return (
      <button type="button" className="btn btn-danger min-h-11" onClick={() => void ask()} aria-label={`${L("Delete", "हटाएँ")}: ${name}`}>
        {L("Delete", "हटाएँ")}
      </button>
    );
  }
  return (
    <div role="alertdialog" aria-label={L("Delete this kundli?", "यह कुंडली हटाएँ?")} className="w-full rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm">
      <p className="font-semibold break-words">{L(`Delete ${name}?`, `${name} को हटाएँ?`)}</p>
      <p className="mt-1">
        {state === "failed"
          ? L("It could not be deleted. Try again.", "हटाया नहीं जा सका। दोबारा प्रयास करें।")
          : saved
            ? L(
                `This also deletes ${saved} saved ${saved === 1 ? "answer, reading or prediction" : "answers, readings and predictions"}. It can't be undone.`,
                `इसके साथ ${saved} सहेजे उत्तर, फलादेश और भविष्यवाणियाँ भी हटेंगे। इसे वापस नहीं लाया जा सकता।`
              )
            : L("It can't be undone.", "इसे वापस नहीं लाया जा सकता।")}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button ref={cancel} type="button" className="btn min-h-11" disabled={state === "busy"} onClick={() => setState("idle")}>
          {L("Keep it", "रहने दें")}
        </button>
        <button type="button" className="btn btn-danger min-h-11" disabled={state === "busy"} onClick={() => void remove()}>
          {L("Delete kundli", "कुंडली हटाएँ")}
        </button>
      </div>
    </div>
  );
}

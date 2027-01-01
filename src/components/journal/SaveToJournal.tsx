"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { useL } from "@/components/ai/useL";
import { db } from "@/lib/db";
import { sameAs, type Draft, type PredictionRecord } from "@/lib/journal";

/** Puts predictions in the journal before their dates come, to be judged after */
export function SaveToJournal({
  profileId,
  drafts,
  source,
  area,
  label,
}: {
  profileId: number;
  drafts: Draft[];
  source: PredictionRecord["source"];
  area?: string;
  label: string;
}) {
  const L = useL();
  const [failed, setFailed] = useState(false);
  const saved = useLiveQuery(() => db.predictions.where("profileId").equals(profileId).toArray(), [profileId]);
  const rows = drafts.map((d): PredictionRecord => ({ ...d, profileId, source, area, createdAt: 0 }));
  const fresh = saved ? rows.filter((r) => !saved.some((s) => sameAs(s, r))) : [];
  const key = JSON.stringify(drafts);
  useEffect(() => setFailed(false), [key]);

  if (!saved || rows.length === 0) return null;
  if (fresh.length === 0) {
    return (
      <p className="no-print text-sm">
        {L("In your journal.", "आपकी डायरी में है।")}{" "}
        <Link href={`/journal/${profileId}`} className="accent-text inline-flex min-h-11 items-center underline">
          {L("Open journal", "डायरी खोलें")}
        </Link>
      </p>
    );
  }
  const save = async () => {
    setFailed(false);
    try {
      const at = Date.now();
      await db.predictions.bulkAdd(fresh.map((r) => ({ ...r, createdAt: at })));
    } catch {
      setFailed(true);
    }
  };
  return (
    <div className="no-print">
      <button type="button" className="btn min-h-11" onClick={() => void save()}>
        {label}
      </button>
      {failed && (
        <p role="alert" className="mt-1 text-sm text-(--color-caution)">
          {L("It could not be saved. Try again.", "सहेजा नहीं जा सका। दोबारा प्रयास करें।")}
        </p>
      )}
    </div>
  );
}

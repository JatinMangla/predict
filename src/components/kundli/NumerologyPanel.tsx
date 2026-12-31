"use client";

import type { Kundli, StoredProfile } from "@/lib/astro/types";
import { NumerologyCard } from "./NumerologyCard";
import { NumerologyPlus } from "./NumerologyPlus";

export function NumerologyPanel({ kundli, profile }: { kundli: Kundli; profile: StoredProfile }) {
  return (
    <div className="space-y-5">
      <NumerologyCard numerology={kundli.numerology} />
      <NumerologyPlus numerology={kundli.numerology} profile={profile} />
    </div>
  );
}

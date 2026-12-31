"use client";

import { Notice, Spinner } from "@/components/ui";
import { useL } from "./useL";

/** Loading or failure of a date calculation */
export function TaskStatus({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  const L = useL();
  if (!error) return <Spinner label={L("Calculating dates…", "तिथियों की गणना हो रही है…")} />;
  return (
    <Notice
      tone="error"
      action={
        <button type="button" onClick={onRetry} className="btn min-h-11!">
          {L("Try again", "फिर प्रयास करें")}
        </button>
      }
    >
      {L("The dates could not be calculated.", "तिथियों की गणना नहीं हो सकी।")} {error}
    </Notice>
  );
}

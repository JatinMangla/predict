"use client";

// The AI reading block shared by the Rashi, Timing and Match pages. The
// streaming state lives here, so the page around it does not re-render while
// an answer is being written.

import { useEffect, type ReactNode } from "react";
import { aiAvailable, fmtCost, type AiCallError, type AiCallResult, type AiConfig } from "@/lib/aiClient";
import { useAiQuota } from "@/lib/useAiQuota";
import { useI18n } from "@/lib/i18n";
import { fmtDateTime } from "@/lib/format";
import { Markdown } from "@/components/Markdown";
import { Notice, SectionTitle, Spinner } from "@/components/ui";
import { AiErrorNotice, NotConfigured, QuotaPill } from "./AiNotices";
import { AnswerCheckNote } from "./AnswerCheckNote";
import { useAiReading } from "./useAiReading";
import type { StreamIo } from "./useStream";
import { useL } from "./useL";

export function AiReading({
  subject,
  version,
  profileIds,
  title,
  buttonLabel,
  request,
  disabled = false,
  primary = true,
  bare = false,
  onBusyChange,
  after,
}: {
  /** readingKey(...) of what this block is about */
  subject: string;
  version: string;
  profileIds: number[];
  title: string;
  buttonLabel: string;
  request: (cfg: AiConfig, io: StreamIo) => Promise<AiCallResult | AiCallError>;
  /** the data the question needs is not ready */
  disabled?: boolean;
  /** this is the page's main action */
  primary?: boolean;
  /** no card of its own (already inside one) */
  bare?: boolean;
  onBusyChange?: (busy: boolean) => void;
  /** shown under a finished reading, given its text */
  after?: (answer: string) => ReactNode;
}) {
  const { t, lang } = useI18n();
  const L = useL();
  const { cfg, usage } = useAiQuota();
  const r = useAiReading(subject, version, profileIds);

  const streaming = r.status === "streaming";
  const available = cfg !== null && aiAvailable(cfg);
  const exhausted = cfg !== null && usage !== null && usage.exhausted && !cfg.serverClaude;
  const blocked = disabled || exhausted || !r.loaded;

  useEffect(() => {
    onBusyChange?.(streaming);
  }, [streaming, onBusyChange]);

  const go = () => {
    if (cfg) void r.run((io) => request(cfg, io));
  };

  return (
    <section className={bare ? "space-y-3" : "card space-y-3 p-4 sm:p-5"}>
      <SectionTitle aside={bare ? undefined : <QuotaPill usage={usage} exhausted={exhausted} />}>{title}</SectionTitle>

      {streaming && !r.text && <Spinner label={t("aiThinking")} />}
      {r.text && <Markdown text={r.text} />}
      {r.reading && <AnswerCheckNote check={r.reading.check} />}
      {r.reading && after?.(r.reading.answer)}

      {r.incomplete && (
        <Notice>{L("This answer is incomplete and has not been saved.", "यह उत्तर अधूरा है और सहेजा नहीं गया।")}</Notice>
      )}
      {r.error && <AiErrorNotice error={r.error} onRetry={available && !blocked ? go : undefined} />}

      {r.reading && (
        <p className="text-xs text-(--color-ink-soft)">
          {L("Written on", "लिखा गया")} {fmtDateTime(r.reading.createdAt, lang)} · {r.reading.provider}
          {r.reading.costUsd !== undefined &&
            ` · ${r.reading.costUsd === 0 ? t("free") : fmtCost(r.reading.costUsd)}`}
        </p>
      )}

      {cfg === null ? (
        <Spinner label={L("Checking AI setup…", "AI सेटअप जाँचा जा रहा है…")} />
      ) : streaming ? (
        <button type="button" onClick={r.stop} className="btn min-h-11!">
          {L("Stop", "रोकें")}
        </button>
      ) : !available ? (
        <NotConfigured />
      ) : (
        <div className="no-print">
          <button
            type="button"
            onClick={go}
            disabled={blocked}
            className={`btn min-h-11! ${primary && !r.reading ? "btn-primary" : ""}`}
          >
            {r.reading || r.incomplete ? L("Read again", "फिर से पढ़वाएँ") : buttonLabel}
          </button>
          {exhausted && (
            <p className="mt-2 text-xs text-(--color-ink-soft)">{t("aiQuotaExhausted")}</p>
          )}
        </div>
      )}

      <p role="status" aria-live="polite" className="sr-only">
        {r.ended === "complete"
          ? L("Reading ready", "फलादेश तैयार है")
          : r.ended === "partial"
            ? L("Reading incomplete", "फलादेश अधूरा है")
            : ""}
      </p>
    </section>
  );
}

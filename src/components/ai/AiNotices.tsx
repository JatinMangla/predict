"use client";

import Link from "next/link";
import { aiErrorKey, type AiCallError, type UsageSummary } from "@/lib/aiClient";
import { useI18n } from "@/lib/i18n";
import { Notice } from "@/components/ui";
import { useL } from "./useL";

/** Why a call failed, with the way out: retry, or sign in again */
export function AiErrorNotice({ error, onRetry }: { error: AiCallError; onRetry?: () => void }) {
  const { t } = useI18n();
  const L = useL();
  if (error === "signed-out") {
    return (
      <Notice
        tone="error"
        action={
          <a href="/login" className="btn min-h-11!">
            {L("Sign in", "साइन इन करें")}
          </a>
        }
      >
        {L("You have been signed out. Sign in again to continue.", "आप साइन आउट हो गए हैं। जारी रखने के लिए फिर साइन इन करें।")}
      </Notice>
    );
  }
  if (error === "key-rejected") {
    return (
      <Notice
        tone="error"
        action={
          <Link href="/settings" className="btn min-h-11!">
            {t("settings")}
          </Link>
        }
      >
        {t(aiErrorKey(error))}
      </Notice>
    );
  }
  return (
    <Notice
      tone="error"
      action={
        onRetry && (
          <button type="button" onClick={onRetry} className="btn min-h-11!">
            {L("Try again", "फिर प्रयास करें")}
          </button>
        )
      }
    >
      {t(aiErrorKey(error))}
    </Notice>
  );
}

export function QuotaPill({ usage, exhausted }: { usage: UsageSummary | null; exhausted: boolean }) {
  const { t } = useI18n();
  if (!usage) return null;
  return (
    <Link
      href="/settings"
      title={t("quotaNote")}
      className={`inline-flex min-h-11 items-center rounded-full border border-(--color-line) px-3 text-xs ${
        exhausted ? "text-(--color-caution)" : "text-(--color-ink-soft)"
      }`}
    >
      {usage.geminiRemaining > 0 || exhausted
        ? `${usage.geminiRemaining}/${usage.geminiLimit} ${t("freeCallsLeft")}`
        : t("backupModelInUse")}
    </Link>
  );
}

export function NotConfigured() {
  const { t } = useI18n();
  return (
    <p className="text-sm text-(--color-ink-soft)">
      {t("aiNotConfigured")} —{" "}
      <Link href="/settings" className="inline-flex min-h-11 items-center underline">
        {t("settings")}
      </Link>
    </p>
  );
}

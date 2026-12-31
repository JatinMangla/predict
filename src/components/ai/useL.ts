"use client";

import { useCallback } from "react";
import { useI18n } from "@/lib/i18n";

/** Inline bilingual strings: L("English", "हिन्दी") */
export function useL() {
  const { lang } = useI18n();
  return useCallback((en: string, hi: string) => (lang === "hi" ? hi : en), [lang]);
}

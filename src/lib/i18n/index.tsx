"use client";

// Lightweight bilingual dictionary with a React context.
// Language preference persists in localStorage.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { en, type Dict } from "./en";
import { hi } from "./hi";

export type Lang = "en" | "hi";

const DICTS: Record<Lang, Dict> = { en, hi };

interface I18nContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: keyof Dict) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: "en",
  setLang: () => {},
  t: (key) => en[key],
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");

  useEffect(() => {
    const stored = localStorage.getItem("lang");
    if (stored === "hi" || stored === "en") setLangState(stored);
  }, []);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    document.documentElement.lang = l;
    localStorage.setItem("lang", l);
  }, []);

  // Stable value: consumers re-render on a language change, nothing else
  const value = useMemo<I18nContextValue>(
    () => ({ lang, setLang, t: (key) => DICTS[lang][key] ?? en[key] ?? key }),
    [lang, setLang]
  );

  return (
    <I18nContext.Provider value={value}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}

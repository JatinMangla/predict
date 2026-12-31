"use client";

import { useI18n } from "@/lib/i18n";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  return (
    <main className="mx-auto max-w-lg p-6 pt-24">
      <h1 className="text-3xl">{L("This page stopped working", "यह पृष्ठ रुक गया")}</h1>
      <p className="mt-3">
        {L(
          "Your saved kundlis are safe on this device. Try the page again, or go back to the start.",
          "आपकी सहेजी कुंडलियाँ इस डिवाइस पर सुरक्षित हैं। पुनः प्रयास करें या आरंभ पर लौटें।"
        )}
      </p>
      <p className="mt-3 break-words text-sm text-(--color-ink-soft)">{error.message}</p>
      <div className="mt-6 flex gap-3">
        <button type="button" onClick={reset} className="btn btn-primary">
          {L("Try again", "पुनः प्रयास करें")}
        </button>
        {/* A full load, so a broken client state cannot follow */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="btn">
          {L("Go to Today", "आज पर जाएँ")}
        </a>
      </div>
    </main>
  );
}

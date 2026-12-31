"use client";

// Numerology-driven theming: each birthday number has a ruling planet and
// colour. Every number carries a dark/light pair, each at least 4.5:1 against
// the card of its theme, because the accent is used for text and buttons.

import { useEffect, type ReactNode } from "react";

const ACCENTS: Record<number, [dark: string, light: string]> = {
  1: ["#ffa94d", "#9c4a00"], // Sun — orange
  2: ["#7fd3e6", "#0b5f75"], // Moon — sea
  3: ["#f2c94c", "#7a5700"], // Jupiter — turmeric
  4: ["#a9b1ff", "#4338ca"], // Rahu — electric blue
  5: ["#6fdcaa", "#046c4e"], // Mercury — green
  6: ["#ff9ecb", "#b01860"], // Venus — pink
  7: ["#c9b2ff", "#6527c9"], // Ketu — violet
  8: ["#9cc2ff", "#1e40af"], // Saturn — blue
  9: ["#ff9b93", "#b3201b"], // Mars — red
};

export function ProfileTheme({
  birthdayNumber,
  children,
}: {
  birthdayNumber?: number;
  children: ReactNode;
}) {
  useEffect(() => {
    const pair = birthdayNumber ? ACCENTS[birthdayNumber] : undefined;
    if (!pair) return;
    const { style } = document.documentElement;
    style.setProperty("--accent-dark", pair[0]);
    style.setProperty("--accent-light", pair[1]);
    return () => {
      style.removeProperty("--accent-dark");
      style.removeProperty("--accent-light");
    };
  }, [birthdayNumber]);

  return <>{children}</>;
}

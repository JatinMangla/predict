"use client";

// Life area, period and date chosen on the Rashi and Timing pages.

import { CATEGORIES } from "@/lib/interpret/categories";
import { dayStart, isIsoDate, isoDate, weekStart } from "./dates";
import { useQuery } from "./useQuery";

export const PERIODS = ["daily", "weekly", "monthly", "yearly"] as const;
export type Period = (typeof PERIODS)[number];

export function useReadingChoice(defaultPeriod: Period) {
  const [params, setQuery] = useQuery();
  const category = CATEGORIES.find((c) => c.key === params.get("area")) ?? CATEGORIES[0];
  const period = PERIODS.find((p) => p === params.get("period")) ?? defaultPeriod;

  const today = isoDate(new Date());
  const dateParam = params.get("date");
  const date = isIsoDate(dateParam) ? dateParam : today;
  const weekParam = params.get("week");
  const weekMs = weekStart(isIsoDate(weekParam) ? dayStart(weekParam) : Date.now());

  /** First day of the range on screen */
  const fromMs =
    period === "daily" ? dayStart(date) : period === "weekly" ? weekMs : dayStart(today);
  const days = { daily: 1, weekly: 7, monthly: 30, yearly: 365 }[period];
  /** Date part of the reading key: rolling ranges are one subject per month */
  const anchor = period === "monthly" || period === "yearly" ? `${today.slice(0, 7)}-01` : isoDate(new Date(fromMs));
  /** The range in words, for the AI */
  const scopeLabel = {
    daily: `the single day ${date}`,
    weekly: `the week of ${isoDate(new Date(weekMs))}`,
    monthly: "the next 30 days",
    yearly: "the next 12 months",
  }[period];

  return { category, period, date, weekMs, fromMs, days, anchor, scopeLabel, setQuery };
}

export type ReadingChoice = ReturnType<typeof useReadingChoice>;

"use client";

import { usePathname } from "next/navigation";
import { getSetting } from "@/lib/db";
import { useEffect, useRef } from "react";

/** Pages that must open offline even if never visited */
const ROUTES = ["/", "/new", "/match", "/calendar", "/settings"];

/** Same name as in lib/reminders, which would bring the calendar engine here */
const REMINDER_SETTING = "reminders";
const CITIES_KEY = "cities-saved-v1";

function whenIdle(fn: () => void): () => void {
  if ("requestIdleCallback" in window) {
    const id = window.requestIdleCallback(fn, { timeout: 10_000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(fn, 3000);
  return () => clearTimeout(id);
}

/**
 * Registers the offline service worker (production only), and once signed in
 * asks it to save the pages needed offline, plus the one being looked at.
 */
export function SwRegister() {
  const pathname = usePathname();
  const warmed = useRef(new Set<string>());

  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
    // Signed out: the middleware would only answer with the login page
    if (pathname === "/login") {
      warmed.current.clear();
      return;
    }

    let cancelled = false;
    const warm = () => {
      const worker = navigator.serviceWorker.controller;
      if (cancelled || !worker) return;
      const first = warmed.current.size === 0;
      const urls = [...(first ? ROUTES : []), pathname].filter((u) => !warmed.current.has(u));
      if (urls.length === 0) return;
      urls.forEach((u) => warmed.current.add(u));
      worker.postMessage({ type: "warm", urls: [...new Set(urls)] });
      // The city list is 2.6 MB and loaded on demand. Fetch it once per device
      // so /new works offline; parsing it on every visit would cost for nothing.
      if (first && !localStorage.getItem(CITIES_KEY)) {
        import("@/data/cities.json")
          .then(() => localStorage.setItem(CITIES_KEY, "1"))
          .catch(() => {});
      }
    };
    let cancelIdle = () => {};
    const schedule = () => {
      cancelIdle();
      cancelIdle = whenIdle(warm);
    };
    // On the very first load the worker takes control a moment later
    navigator.serviceWorker.addEventListener("controllerchange", schedule);
    schedule();
    return () => {
      cancelled = true;
      cancelIdle();
      navigator.serviceWorker.removeEventListener("controllerchange", schedule);
    };
  }, [pathname]);

  // Reminders: refresh the coming mornings once per visit, then look at the
  // clock every minute while the app is open
  const signedOut = pathname === "/login";
  useEffect(() => {
    if (signedOut || !("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    let gone = false;
    void getSetting(REMINDER_SETTING)
      .then(async (raw) => {
        if (gone || !raw || !JSON.parse(raw).enabled) return;
        const { syncReminders } = await import("@/lib/reminderSync");
        await navigator.serviceWorker.ready;
        await syncReminders(document.documentElement.lang === "hi" ? "hi" : "en");
      })
      .catch(() => {});
    const timer = setInterval(() => navigator.serviceWorker.controller?.postMessage({ type: "check-reminders" }), 60_000);
    return () => {
      gone = true;
      clearInterval(timer);
    };
  }, [signedOut]);

  return null;
}

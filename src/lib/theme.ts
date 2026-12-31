"use client";

// Theme preference. "system" follows the OS; the resolved value lives on
// <html data-theme> and is first applied by the inline script in layout.tsx.

import { useEffect, useState } from "react";

export type ThemePref = "system" | "light" | "dark";

function resolve(p: ThemePref): "light" | "dark" {
  if (p !== "system") return p;
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function useTheme(): [ThemePref, (p: ThemePref) => void] {
  const [pref, setPref] = useState<ThemePref>("system");

  useEffect(() => {
    const s = localStorage.getItem("theme");
    if (s === "light" || s === "dark") setPref(s);
  }, []);

  useEffect(() => {
    if (pref !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => {
      if (!localStorage.getItem("theme")) document.documentElement.dataset.theme = resolve("system");
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [pref]);

  const set = (p: ThemePref) => {
    setPref(p);
    if (p === "system") localStorage.removeItem("theme");
    else localStorage.setItem("theme", p);
    document.documentElement.dataset.theme = resolve(p);
  };
  return [pref, set];
}

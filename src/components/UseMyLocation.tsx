"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { distanceKm } from "@/lib/cities";
import { locate, locationPermission, type LocateError } from "@/lib/geolocate";
import { setCurrentPlace, type Place } from "@/lib/place";

const DISMISSED = "locationAskDismissed";

function useLocate() {
  const [state, setState] = useState<"idle" | "busy" | LocateError>("idle");
  const run = async () => {
    setState("busy");
    const r = await locate();
    if (typeof r === "string") return setState(r);
    await setCurrentPlace(r);
    setState("idle");
  };
  return { state, run };
}

function LocateProblem({ state }: { state: "idle" | "busy" | LocateError }) {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  if (state === "idle" || state === "busy") return null;
  return (
    <p role="alert" className="mt-2 text-sm text-(--color-caution)">
      {state === "denied"
        ? L(
            "Location is blocked for this site. Allow it in the browser's site settings, or choose your city by name.",
            "इस साइट के लिए स्थान की अनुमति बंद है। ब्राउज़र की साइट सेटिंग्स में अनुमति दें, या शहर का नाम चुनें।"
          )
        : L(
            "Your location couldn't be found. Turn on location on this device, or choose your city by name.",
            "आपका स्थान नहीं मिल सका। डिवाइस पर लोकेशन चालू करें, या शहर का नाम चुनें।"
          )}
    </p>
  );
}

/** Settings: one button beside the city search */
export function UseMyLocationButton() {
  const { lang } = useI18n();
  const { state, run } = useLocate();
  return (
    <div>
      <button type="button" className="btn" disabled={state === "busy"} onClick={() => void run()}>
        {state === "busy"
          ? lang === "hi" ? "स्थान खोजा जा रहा है…" : "Finding your location…"
          : lang === "hi" ? "मेरे स्थान का उपयोग करें" : "Use my location"}
      </button>
      <LocateProblem state={state} />
    </div>
  );
}

/**
 * Today: explains why location is wanted, then lets the browser ask. If
 * permission was given before, the place is kept current without asking.
 */
export function LocationAsk({ here }: { here: Place | null }) {
  const { lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const { state, run } = useLocate();
  const [show, setShow] = useState(false);
  const checked = useRef(false);

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    void (async () => {
      // A city chosen by name is the user's decision: leave it alone
      if (here && here.source !== "device") return;
      const permission = await locationPermission();
      if (permission === "granted") {
        const r = await locate();
        if (typeof r === "string") return;
        if (!here || distanceKm(here.latitude, here.longitude, r.latitude, r.longitude) > 25) await setCurrentPlace(r);
      } else if (!here && !localStorage.getItem(DISMISSED)) {
        setShow(true);
      }
    })();
  }, [here]);

  if (!show || here) return null;
  return (
    <section className="card mb-5 p-5" aria-labelledby="location-ask">
      <h2 id="location-ask" className="text-base font-semibold">
        {L("Use your location for today's timings?", "आज के समय के लिए अपने स्थान का उपयोग करें?")}
      </h2>
      <p className="mt-1 max-w-prose text-sm text-(--color-ink-soft)">
        {L(
          "Rahu Kaal, choghadiya and sunrise change with where you are. Your browser will ask for permission.",
          "राहु काल, चौघड़िया और सूर्योदय आपके स्थान के अनुसार बदलते हैं। ब्राउज़र आपसे अनुमति माँगेगा।"
        )}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" disabled={state === "busy"} onClick={() => void run()}>
          {state === "busy" ? L("Finding your location…", "स्थान खोजा जा रहा है…") : L("Use my location", "मेरे स्थान का उपयोग करें")}
        </button>
        <Link href="/settings" className="btn">
          {L("Choose a city", "शहर चुनें")}
        </Link>
        <button
          type="button"
          className="btn"
          onClick={() => {
            localStorage.setItem(DISMISSED, "1");
            setShow(false);
          }}
        >
          {L("Not now", "अभी नहीं")}
        </button>
      </div>
      <LocateProblem state={state} />
    </section>
  );
}

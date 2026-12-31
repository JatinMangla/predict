"use client";

// Birth details entry — everything the engine needs for an accurate kundli:
// name, gender, date, exact time, and place (offline autocomplete with a
// manual-coordinates fallback for villages not in the database).

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { db } from "@/lib/db";
import { useI18n } from "@/lib/i18n";
import { birthTimeIssue } from "@/lib/astro/kundli";
import { Notice, PageHeader, Segmented } from "@/components/ui";
import { CitySearch, type CityPick } from "./CitySearch";
import { MAX_DATE, MIN_DATE, parseCoordinate, validateBirth, type BirthError, type BirthField } from "./validate";
import type { StoredProfile } from "@/lib/astro/types";

const TIMEZONES = [
  "Asia/Kolkata", "Asia/Dubai", "Asia/Kathmandu", "Asia/Dhaka", "Asia/Karachi",
  "Asia/Singapore", "Asia/Tokyo", "Australia/Sydney", "Europe/London",
  "Europe/Berlin", "Europe/Paris", "America/New_York", "America/Chicago",
  "America/Denver", "America/Los_Angeles", "America/Toronto", "UTC",
];

const ERRORS: Record<BirthError, [string, string]> = {
  required: ["Fill in this field.", "यह जानकारी भरें।"],
  "date-range": ["Enter a date between 1900 and 2099.", "1900 से 2099 के बीच की तिथि भरें।"],
  "pick-city": ["Choose a city from the list, or enter coordinates.", "सूची से शहर चुनें, या निर्देशांक भरें।"],
  number: ["Enter a number, such as 28.61.", "संख्या भरें, जैसे 28.61।"],
  "lat-range": ["Latitude must be between -90 and 90.", "अक्षांश -90 से 90 के बीच होना चाहिए।"],
  "lon-range": ["Longitude must be between -180 and 180.", "देशांतर -180 से 180 के बीच होना चाहिए।"],
};

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: ReactNode;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-sm text-(--color-ink-soft)">
        {label}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm text-(--color-caution)">
          {error}
        </p>
      )}
    </div>
  );
}

export function BirthDetailsForm({ existing }: { existing?: StoredProfile }) {
  const { t, lang } = useI18n();
  const L = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const router = useRouter();
  const [name, setName] = useState(existing?.name ?? "");
  const [gender, setGender] = useState<StoredProfile["gender"]>(existing?.gender ?? "male");
  const [date, setDate] = useState(existing?.localDateTime.slice(0, 10) ?? "");
  const [time, setTime] = useState(existing?.localDateTime.slice(11, 16) ?? "");
  const [place, setPlace] = useState(existing?.place ?? "");
  const [lat, setLat] = useState<string>(existing ? String(existing.latitude) : "");
  const [lon, setLon] = useState<string>(existing ? String(existing.longitude) : "");
  const [tz, setTz] = useState(existing?.timezone ?? "Asia/Kolkata");
  const [manual, setManual] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const values = { name, date, time, place, lat, lon, manual };
  const errors = submitted ? validateBirth(values) : {};
  const message = (f: BirthField) => {
    const code = errors[f];
    return code ? L(...ERRORS[code]) : undefined;
  };
  const a11y = (f: BirthField, id: string) =>
    errors[f] ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {};

  const zones = Array.from(
    new Set([
      ...TIMEZONES,
      tz,
      ...((Intl as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? []),
    ])
  );

  // A warning, not an error: the entry may still be what the certificate says
  const timeIssue = date && time && tz ? birthTimeIssue(`${date}T${time}`, tz) : null;

  const onPick = (c: CityPick) => {
    setPlace(c.place);
    setLat(String(c.latitude));
    setLon(String(c.longitude));
    setTz(c.timezone);
  };

  const onType = (text: string) => {
    setPlace(text);
    // With hand-typed coordinates the text is only the place's name
    if (!manual) {
      setLat("");
      setLon("");
    }
  };

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitted(true);
    setSaveFailed(false);
    const first = Object.keys(validateBirth(values))[0];
    if (first) {
      e.currentTarget.querySelector<HTMLElement>(`#birth-${first}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      const now = Date.now();
      const profile: StoredProfile = {
        ...(existing?.id ? { id: existing.id } : {}),
        name: name.trim(),
        gender,
        localDateTime: `${date}T${time}`,
        timezone: tz,
        latitude: parseCoordinate(lat),
        longitude: parseCoordinate(lon),
        place: place.trim(),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      const id = await db.profiles.put(profile);
      // Ask the browser not to evict saved kundlis when storage runs low
      void navigator.storage?.persist?.().catch(() => {});
      router.push(`/kundli/${id}`);
    } catch {
      setSaveFailed(true);
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title={t("birthDetails")} />
      <form onSubmit={submit} noValidate className="card space-y-5 p-5 sm:p-6">
        <Field id="birth-name" label={t("fullName")} error={message("name")}>
          <input
            id="birth-name"
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            autoComplete="off"
            {...a11y("name", "birth-name")}
          />
          <p className="mt-1 text-xs text-(--color-ink-soft)">
            {L(
              "A Hindi name works. The name number needs the Latin (English) spelling.",
              "हिंदी में नाम चलता है। नामांक के लिए अंग्रेज़ी वर्तनी चाहिए।"
            )}
          </p>
        </Field>

        <div>
          <p className="mb-1 text-sm text-(--color-ink-soft)">{t("gender")}</p>
          <Segmented
            label={t("gender")}
            value={gender}
            onChange={setGender}
            options={(["male", "female", "other"] as const).map((g) => ({ value: g, label: t(g) }))}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="birth-date" label={t("birthDate")} error={message("date")}>
            <input
              id="birth-date"
              type="date"
              className="field"
              value={date}
              min={MIN_DATE}
              max={MAX_DATE}
              onChange={(e) => setDate(e.target.value)}
              {...a11y("date", "birth-date")}
            />
          </Field>
          <Field id="birth-time" label={t("birthTime")} error={message("time")}>
            <input
              id="birth-time"
              type="time"
              className="field"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              {...a11y("time", "birth-time")}
            />
          </Field>
        </div>
        {timeIssue && (
          <Notice>
            {timeIssue === "gap"
              ? L(
                  "Clocks jumped forward then, so this time did not exist at the birth place. Check the time on the birth record.",
                  "उस समय घड़ियाँ आगे की गई थीं, इसलिए जन्म स्थान पर यह समय था ही नहीं। जन्म प्रमाण पत्र पर समय जाँचें।"
                )
              : L(
                  "Clocks were set back then, so this time happened twice. The chart may be an hour out; check which one is meant.",
                  "उस समय घड़ियाँ पीछे की गई थीं, इसलिए यह समय दो बार आया। कुंडली में एक घंटे का अंतर हो सकता है; सही समय की पुष्टि करें।"
                )}
          </Notice>
        )}
        <p className="text-xs text-(--color-ink-soft)">{t("timeAccuracyNote")}</p>

        <div>
          <Field id="birth-place" label={t("birthPlace")} error={message("place")}>
            <CitySearch
              id="birth-place"
              value={place}
              onPick={onPick}
              onType={onType}
              picked={!Number.isNaN(parseCoordinate(lat)) && !Number.isNaN(parseCoordinate(lon))}
              invalid={Boolean(errors.place)}
              describedBy={errors.place ? "birth-place-error" : undefined}
            />
          </Field>
          <button
            type="button"
            onClick={() => setManual(!manual)}
            aria-expanded={manual}
            className="mt-1 min-h-11 text-sm text-(--color-ink-soft) underline"
          >
            {t("manualCoords")}
          </button>
        </div>

        {manual && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="birth-lat" label={t("latitude")} error={message("lat")}>
              <input
                id="birth-lat"
                inputMode="text"
                className="field"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                placeholder="28.61"
                {...a11y("lat", "birth-lat")}
              />
            </Field>
            <Field id="birth-lon" label={t("longitude")} error={message("lon")}>
              <input
                id="birth-lon"
                inputMode="text"
                className="field"
                value={lon}
                onChange={(e) => setLon(e.target.value)}
                placeholder="77.21"
                {...a11y("lon", "birth-lon")}
              />
            </Field>
            <div className="sm:col-span-2">
              <Field id="birth-tz" label={t("timezone")}>
                <select id="birth-tz" className="field" value={tz} onChange={(e) => setTz(e.target.value)}>
                  {zones.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </div>
        )}

        {lat && lon && !manual && (
          <p className="text-xs text-(--color-ink-soft)">
            {place} · {Number(lat).toFixed(2)}°, {Number(lon).toFixed(2)}° · {tz}
          </p>
        )}

        {saveFailed && (
          <Notice tone="error">
            {L(
              "The kundli could not be saved. Check that this browser allows storage, then try again.",
              "कुंडली सहेजी नहीं जा सकी। जाँचें कि ब्राउज़र स्टोरेज की अनुमति देता है, फिर दोबारा प्रयास करें।"
            )}
          </Notice>
        )}

        <button type="submit" disabled={busy} className="btn btn-primary w-full">
          {busy ? L("Saving…", "सहेजा जा रहा है…") : t("save")}
        </button>
      </form>
    </div>
  );
}

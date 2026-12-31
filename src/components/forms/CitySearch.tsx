"use client";

// Offline city autocomplete over the bundled GeoNames dataset.
// Rows: [name, state, countryCode, lat, lon, timezone, population]

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useI18n } from "@/lib/i18n";

export type CityRow = [string, string, string, number, number, string, number];

export interface CityPick {
  place: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

let citiesCache: CityRow[] | null = null;

async function loadCities(): Promise<CityRow[]> {
  if (!citiesCache) {
    const mod = await import("@/data/cities.json");
    citiesCache = mod.default as CityRow[];
  }
  return citiesCache;
}

function search(cities: CityRow[], q: string): CityRow[] {
  const starts: CityRow[] = [];
  const contains: CityRow[] = [];
  for (const c of cities) {
    const name = c[0].toLowerCase();
    if (name.startsWith(q)) starts.push(c);
    else if (name.includes(q)) contains.push(c);
    if (starts.length >= 30) break;
  }
  return [...starts, ...contains].slice(0, 12);
}

const labelOf = (c: CityRow) => `${c[0]}${c[1] ? ", " + c[1] : ""}, ${c[2]}`;

export function CitySearch({
  value,
  onPick,
  onType,
  id,
  picked,
  invalid,
  describedBy,
}: {
  value: string;
  onPick: (c: CityPick) => void;
  /** the text changed by hand, so any earlier pick no longer applies */
  onType?: (text: string) => void;
  /** input id, for an outside <label htmlFor> */
  id?: string;
  /** whether the shown value is a chosen city (default: it matches `value`) */
  picked?: boolean;
  invalid?: boolean;
  describedBy?: string;
}) {
  const { t, lang } = useI18n();
  const autoId = useId();
  const inputId = id ?? autoId;
  const listId = `${inputId}-list`;
  const statusId = `${inputId}-status`;

  const [query, setQuery] = useState(value);
  const [results, setResults] = useState<CityRow[]>([]);
  /** the query `results` answers, so "no match" is never shown early */
  const [searched, setSearched] = useState("");
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => setQuery(value), [value]);

  const q = query.trim().toLowerCase();

  useEffect(() => {
    setActive(-1);
    if (!open || q.length < 2) {
      setResults([]);
      setSearched("");
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      loadCities().then(
        (cities) => {
          if (cancelled) return;
          setFailed(false);
          setResults(search(cities, q));
          setSearched(q);
        },
        () => {
          if (!cancelled) setFailed(true);
        }
      );
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q, open]);

  useEffect(() => {
    if (active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, listId]);

  const expanded = open && results.length > 0;

  const choose = (c: CityRow) => {
    const label = labelOf(c);
    setQuery(label);
    setOpen(false);
    onPick({ place: label, latitude: c[3], longitude: c[4], timezone: c[5] });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!expanded) return setOpen(true);
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((a) => (a < 0 && step < 0 ? results.length - 1 : (a + step + results.length) % results.length));
    } else if (e.key === "Enter" && expanded) {
      e.preventDefault();
      choose(results[Math.max(active, 0)]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  };

  const unpicked = picked === undefined ? query !== value : !picked;
  let status = "";
  if (open && q.length >= 2 && failed) {
    status =
      lang === "hi"
        ? "शहरों की सूची लोड नहीं हुई। इंटरनेट जाँचें और दोबारा टाइप करें।"
        : "The city list could not load. Check your connection and type again.";
  } else if (open && searched === q && q.length >= 2 && results.length === 0) {
    status =
      lang === "hi"
        ? "कोई शहर नहीं मिला। अंग्रेज़ी वर्तनी या पास का बड़ा शहर आज़माएँ।"
        : "No city found. Try another spelling or the nearest larger town.";
  } else if (!open && q.length >= 2 && unpicked) {
    status = lang === "hi" ? "सूची से एक शहर चुनें।" : "Choose a city from the list.";
  }

  return (
    <div
      ref={boxRef}
      className="relative"
      onBlur={(e) => {
        if (!boxRef.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <input
        id={inputId}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded && active >= 0 ? `${listId}-${active}` : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={[describedBy, statusId].filter(Boolean).join(" ")}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          onType?.(e.target.value);
        }}
        onClick={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={t("searchCity")}
        className="field"
        autoComplete="off"
      />
      <ul
        id={listId}
        role="listbox"
        aria-label={t("birthPlace")}
        hidden={!expanded}
        // keep focus in the input while clicking or dragging the list
        onMouseDown={(e) => e.preventDefault()}
        className="card absolute z-20 mt-1 max-h-64 w-full overflow-auto shadow-xl"
      >
        {results.map((c, i) => (
          <li
            key={`${labelOf(c)}-${c[3]}-${c[4]}`}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            onClick={() => choose(c)}
            className={`flex min-h-11 cursor-pointer items-center px-3 py-2 text-sm hover:bg-(--color-surface-3) ${
              i === active ? "bg-(--color-surface-3)" : ""
            }`}
          >
            <span>
              {c[0]}
              <span className="text-(--color-ink-soft)">
                {c[1] ? `, ${c[1]}` : ""} · {c[2]}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <p id={statusId} role="status" className="mt-1 text-xs text-(--color-ink-soft) empty:mt-0">
        {status}
      </p>
    </div>
  );
}

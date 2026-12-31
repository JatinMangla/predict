// Field checks for the birth details form. Returns error codes so the form
// can word them in either language.

export interface BirthValues {
  name: string;
  date: string;
  time: string;
  place: string;
  lat: string;
  lon: string;
  /** coordinates are being typed by hand */
  manual: boolean;
}

export type BirthField = "name" | "date" | "time" | "place" | "lat" | "lon";
export type BirthError = "required" | "date-range" | "pick-city" | "number" | "lat-range" | "lon-range";

export const MIN_DATE = "1900-01-01";
export const MAX_DATE = "2099-12-31";

/** NaN for blank or non-numeric input (Number("") would silently give 0) */
export function parseCoordinate(raw: string): number {
  const s = raw.trim();
  return s === "" ? NaN : Number(s);
}

export function validateBirth(v: BirthValues): Partial<Record<BirthField, BirthError>> {
  const errors: Partial<Record<BirthField, BirthError>> = {};
  if (!v.name.trim()) errors.name = "required";
  if (!v.date) errors.date = "required";
  else if (v.date < MIN_DATE || v.date > MAX_DATE) errors.date = "date-range";
  if (!v.time) errors.time = "required";

  const lat = parseCoordinate(v.lat);
  const lon = parseCoordinate(v.lon);
  if (!v.place.trim()) errors.place = "required";
  else if (!v.manual && (Number.isNaN(lat) || Number.isNaN(lon))) errors.place = "pick-city";

  if (v.manual) {
    if (!v.lat.trim()) errors.lat = "required";
    else if (!Number.isFinite(lat)) errors.lat = "number";
    else if (Math.abs(lat) > 90) errors.lat = "lat-range";
    if (!v.lon.trim()) errors.lon = "required";
    else if (!Number.isFinite(lon)) errors.lon = "number";
    else if (Math.abs(lon) > 180) errors.lon = "lon-range";
  }
  return errors;
}

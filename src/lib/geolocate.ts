// "Use my location": the browser's position, named from the city list on this
// device. The coordinates are not sent anywhere to be looked up.

import { cityAt, cityLabel, loadCities } from "./cities";
import type { Place } from "./place";

export type LocateError = "denied" | "unavailable" | "unsupported";

export async function locationPermission(): Promise<PermissionState | "unknown"> {
  try {
    return (await navigator.permissions.query({ name: "geolocation" })).state;
  } catch {
    return "unknown";
  }
}

/** Shows the browser's permission prompt if it has not been answered yet */
export async function locate(): Promise<Place | LocateError> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return "unsupported";
  const pos = await new Promise<GeolocationPosition | LocateError>((resolve) =>
    navigator.geolocation.getCurrentPosition(
      resolve,
      (e) => resolve(e.code === e.PERMISSION_DENIED ? "denied" : "unavailable"),
      // Sunrise needs a town, not a doorstep: a rough, recent fix is enough
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 30 * 60_000 }
    )
  );
  if (typeof pos === "string") return pos;

  // About 1 km: as exact as the timings can use
  const latitude = Math.round(pos.coords.latitude * 100) / 100;
  const longitude = Math.round(pos.coords.longitude * 100) / 100;
  const found = await loadCities()
    .then((c) => cityAt(c, latitude, longitude))
    .catch(() => null);
  return {
    place: found && found.km < 200 ? cityLabel(found.city) : `${latitude}°, ${longitude}°`,
    latitude,
    longitude,
    // The device's clock is set for where it is; the city's zone is the backup
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || found?.city[5] || "",
    source: "device",
  };
}

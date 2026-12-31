// The bundled GeoNames city list, loaded on demand (2.6 MB).

/** [name, state, countryCode, lat, lon, timezone, population] */
export type CityRow = [string, string, string, number, number, string, number];

let cache: CityRow[] | null = null;

export async function loadCities(): Promise<CityRow[]> {
  if (!cache) cache = (await import("@/data/cities.json")).default as CityRow[];
  return cache;
}

export const cityLabel = (c: CityRow): string => `${c[0]}${c[1] ? ", " + c[1] : ""}, ${c[2]}`;

const RAD = Math.PI / 180;

/** Great-circle distance in km */
export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const a =
    Math.sin(((lat2 - lat1) * RAD) / 2) ** 2 +
    Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(((lon2 - lon1) * RAD) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** The largest city within 15 km (so a suburb reads as its city), else the nearest */
export function cityAt(cities: CityRow[], lat: number, lon: number): { city: CityRow; km: number } | null {
  let near: { city: CityRow; km: number } | null = null;
  let big: { city: CityRow; km: number } | null = null;
  for (const city of cities) {
    const km = distanceKm(lat, lon, city[3], city[4]);
    if (!near || km < near.km) near = { city, km };
    if (km <= 15 && (!big || city[6] > big.city[6])) big = { city, km };
  }
  return big ?? near;
}

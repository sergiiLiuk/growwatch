export interface StoredLocation {
  lat: number;
  lng: number;
  city?: string | null;
}

export interface CityResult {
  name: string;
  region: string | null;
  country: string | null;
  lat: number;
  lng: number;
}

/** The old app silently used Copenhagen when location access failed and saved it. */
export const LEGACY_FALLBACK = { lat: 55.68, lng: 12.57 };

export function isLegacyFallback(loc: { lat: number; lng: number } | null | undefined): boolean {
  return !!loc && loc.lat === LEGACY_FALLBACK.lat && loc.lng === LEGACY_FALLBACK.lng;
}

function isValid(loc: unknown): loc is StoredLocation {
  const l = loc as StoredLocation | null;
  return !!l && typeof l.lat === 'number' && typeof l.lng === 'number'
    && Number.isFinite(l.lat) && Number.isFinite(l.lng)
    && !isLegacyFallback(l);
}

/**
 * The location to use for weather: the one saved on the server, else the
 * browser's cached copy, else none. There is deliberately no default place.
 */
export function resolveStoredLocation(server: StoredLocation | null, cachedRaw: string | null): StoredLocation | null {
  if (isValid(server)) return server;
  if (!cachedRaw) return null;
  try {
    const cached = JSON.parse(cachedRaw);
    return isValid(cached) ? cached : null;
  } catch {
    return null;
  }
}

/** "Aarhus, Central Jutland, Denmark" */
export function cityLabel(c: CityResult): string {
  return [c.name, c.region, c.country].filter(Boolean).join(', ');
}

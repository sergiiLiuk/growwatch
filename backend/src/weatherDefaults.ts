// Same values as frontend/src/app/core/services/user-settings.service.ts (DEFAULT_*_THRESHOLD). Keep in step.
export const DEFAULT_FROST_THRESHOLD = 2;
export const DEFAULT_HEAT_THRESHOLD = 32;
/** Old hard-coded Copenhagen fallback; a saved location equal to this was never a real choice. */
export const LEGACY_FALLBACK = { lat: 55.68, lng: 12.57 };
/** m/s; same value as DEFAULT_WIND_THRESHOLD in the frontend user-settings.service.ts. */
export const DEFAULT_WIND_THRESHOLD = 14;

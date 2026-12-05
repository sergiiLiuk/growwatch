/**
 * Last spring frost date for a location, from Open-Meteo history.
 *
 * For each past year we take the last day in January–June with a daily minimum
 * of FROST_AIR_TEMP (2 °C) or lower, then the date by which 80% of those years were frost-free
 * (frost after it happens in fewer than 1 year in 5). Returned as "MM-DD".
 */

/** Used when there is no location, or the history can't be fetched. A typical Danish date. */
export const DEFAULT_LAST_FROST = '05-10';
/** Years of history used. */
export const LAST_FROST_YEARS = 20;
/** Fewer usable years than this and we don't trust the estimate. */
const MIN_YEARS = 5;
/**
 * A night counts as frost when the air at 2 m drops to this (°C) or below. Plants get
 * ground frost near the soil while the air is still a little above 0 °C, so 0 °C
 * would make the last frost date 1–2 weeks too early for gardeners.
 */
export const FROST_AIR_TEMP = 2;
/** An estimate before this date ("MM-DD") means spring frost is rare: the Nordic calendar may not fit. */
export const MILD_BEFORE = '03-01';

const CUMULATIVE = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
/** Day of a non-leap year (0-based) for a "YYYY-MM-DD" date, so years compare evenly. */
const dayOfYear = (iso: string) => CUMULATIVE[Number(iso.slice(5, 7)) - 1] + Number(iso.slice(8, 10)) - 1;
const fromDayOfYear = (day: number) => {
    let m = 11;
    while (CUMULATIVE[m] > day) m--;
    return `${String(m + 1).padStart(2, '0')}-${String(day - CUMULATIVE[m] + 1).padStart(2, '0')}`;
};

/** "MM-DD" from daily dates and minimum temperatures, or null when there are too few years. */
export function lastFrostFromDaily(dates: string[], mins: (number | null)[]): string | null {
    const lastByYear = new Map<string, number>();
    const seenYears = new Set<string>();
    for (let i = 0; i < dates.length; i++) {
        const iso = dates[i];
        const month = Number(iso.slice(5, 7));
        if (month > 6) continue;
        const year = iso.slice(0, 4);
        seenYears.add(year);
        const min = mins[i];
        if (min === null || min === undefined || min > FROST_AIR_TEMP) continue;
        const day = dayOfYear(iso);
        if (day > (lastByYear.get(year) ?? -1)) lastByYear.set(year, day);
    }
    if (seenYears.size < MIN_YEARS) return null;
    // A year with no spring frost at all counts as frost-free from 1 January (-1 + 1 = day 0).
    const days = [...seenYears].map(y => lastByYear.get(y) ?? -1).sort((a, b) => a - b);
    const idx = Math.max(0, Math.ceil(days.length * 0.8) - 1);
    return fromDayOfYear(days[idx] + 1);
}

export type DailyMinFetcher = (lat: number, lng: number) => Promise<{ dates: string[]; mins: (number | null)[] }>;

/** Daily minimum temperatures for the last LAST_FROST_YEARS full years from the Open-Meteo archive. */
export const openMeteoDailyMins: DailyMinFetcher = async (lat, lng) => {
    const lastYear = new Date().getUTCFullYear() - 1;
    const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat.toFixed(2)}&longitude=${lng.toFixed(2)}`
        + `&start_date=${lastYear - LAST_FROST_YEARS + 1}-01-01&end_date=${lastYear}-06-30&daily=temperature_2m_min&timezone=auto`;
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`Open-Meteo archive ${res.status}`);
    const body = await res.json() as { daily?: { time?: string[]; temperature_2m_min?: (number | null)[] } };
    return { dates: body.daily?.time ?? [], mins: body.daily?.temperature_2m_min ?? [] };
};

/** The location's last frost date, or null when it can't be worked out (the caller falls back). */
export async function estimateLastFrost(lat: number, lng: number, fetcher: DailyMinFetcher = openMeteoDailyMins): Promise<string | null> {
    try {
        const { dates, mins } = await fetcher(lat, lng);
        return lastFrostFromDaily(dates, mins);
    } catch (err) {
        console.error('Last frost estimate failed:', err);
        return null;
    }
}

/** "MM-DD" between 01-01 and 06-30, the only range a spring last frost can have. */
export function isValidLastFrost(value: string): boolean {
    if (!/^\d{2}-\d{2}$/.test(value)) return false;
    const m = Number(value.slice(0, 2));
    const d = Number(value.slice(3, 5));
    const len = [31, 29, 31, 30, 31, 30][m - 1];
    return m >= 1 && m <= 6 && d >= 1 && d <= len;
}

/**
 * Greenhouse jobs from the outdoor forecast: one or two concrete things to do
 * on a given day (open the vents, close up before frost, …). Pure rules, so
 * the Home list and the evening push always agree. Nothing is measured inside
 * the greenhouse; every trigger is the outdoor forecast for the user's saved
 * location and the thresholds the user already set for weather warnings.
 */

export type GreenhouseJobKind = 'closeUp' | 'windSecure' | 'shadeWater' | 'ventClose' | 'ventOpen';

/** Most urgent first; also the order jobs are shown in. */
export const JOB_PRIORITY: GreenhouseJobKind[] = ['closeUp', 'windSecure', 'shadeWater', 'ventClose', 'ventOpen'];
export const MAX_JOBS_PER_DAY = 2;

/** A sunny day at or above this outdoor maximum heats a closed greenhouse well past it. Starting value, to tune. */
export const VENT_OPEN_MIN_MAX = 18;
/** "Cold night" after a warm day, for closing the vents in the afternoon. */
export const COLD_NIGHT_MAX = 8;
/** Sunshine that counts as a sunny day when the weather code alone does not say so. */
const SUNNY_SECONDS = 6 * 3600;

export interface ForecastDay {
    /** Local date, YYYY-MM-DD. */
    date: string;
    /** Daily minimum: the early morning of this date, i.e. the night before it. */
    min: number;
    max: number;
    /** m/s */
    windMax?: number | null;
    weatherCode?: number | null;
    /** Seconds of sunshine. */
    sunshine?: number | null;
}

export interface JobThresholds { frost: number; heat: number; wind: number }

export interface GreenhouseJob {
    job: GreenhouseJobKind;
    /** The day the job is for, YYYY-MM-DD. */
    day: string;
    /** The forecast value the job is about (°C, or m/s for wind), for the copy. */
    value: number;
}

export function isSunny(d: ForecastDay): boolean {
    if (typeof d.weatherCode === 'number' && d.weatherCode <= 2) return true;
    return typeof d.sunshine === 'number' && d.sunshine >= SUNNY_SECONDS;
}

/**
 * Jobs for `days[i]`, most urgent first, at most two. Frost and the cold night
 * read the next day's minimum (tonight), so they need `days[i + 1]`.
 */
export function jobsForDay(days: ForecastDay[], i: number, t: JobThresholds): GreenhouseJob[] {
    const d = days[i];
    if (!d) return [];
    const next = days[i + 1];
    const found = new Map<GreenhouseJobKind, number>();

    const frostTonight = !!next && next.min <= t.frost;
    if (frostTonight) found.set('closeUp', next!.min);
    if (typeof d.windMax === 'number' && d.windMax >= t.wind) found.set('windSecure', d.windMax);
    const hot = d.max >= t.heat;
    if (hot) found.set('shadeWater', d.max);
    if (!frostTonight && next && d.max >= VENT_OPEN_MIN_MAX && next.min <= COLD_NIGHT_MAX) found.set('ventClose', next.min);
    if (!hot && d.max >= VENT_OPEN_MIN_MAX && isSunny(d)) found.set('ventOpen', d.max);

    return JOB_PRIORITY
        .filter(k => found.has(k))
        .slice(0, MAX_JOBS_PER_DAY)
        .map(job => ({ job, day: d.date, value: found.get(job)! }));
}

/** Open-Meteo daily forecast, 3 days from today in the location's own timezone. */
export async function openMeteoDays(lat: number, lng: number): Promise<ForecastDay[] | null> {
    try {
        const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
            `&daily=temperature_2m_min,temperature_2m_max,wind_speed_10m_max,weather_code,sunshine_duration` +
            `&wind_speed_unit=ms&forecast_days=3&timezone=auto`, { signal: AbortSignal.timeout(10_000) });
        if (!res.ok) return null;
        const d: any = await res.json();
        const daily = d?.daily;
        if (!Array.isArray(daily?.time)) return null;
        const days: ForecastDay[] = daily.time.map((date: string, i: number) => ({
            date,
            min: daily.temperature_2m_min?.[i],
            max: daily.temperature_2m_max?.[i],
            windMax: daily.wind_speed_10m_max?.[i] ?? null,
            weatherCode: daily.weather_code?.[i] ?? null,
            sunshine: daily.sunshine_duration?.[i] ?? null,
        }));
        return days.every(x => typeof x.min === 'number' && typeof x.max === 'number') ? days : null;
    } catch {
        return null;
    }
}

const CACHE_MS = 60 * 60 * 1000;
const cache = new Map<string, { at: number; days: Promise<ForecastDay[] | null> }>();

/** One Open-Meteo call per rounded location per hour, shared by every user there. */
export function cachedDays(lat: number, lng: number, fetcher = openMeteoDays, now = Date.now()): Promise<ForecastDay[] | null> {
    const la = Number(lat.toFixed(2));
    const ln = Number(lng.toFixed(2));
    const key = `${la},${ln}`;
    const hit = cache.get(key);
    if (hit && now - hit.at < CACHE_MS) return hit.days;
    const days = fetcher(la, ln).then(r => {
        if (!r) cache.delete(key); // retry on the next call
        return r;
    });
    cache.set(key, { at: now, days });
    if (cache.size > 2000) cache.delete(cache.keys().next().value!);
    return days;
}

export function clearJobsCache() {
    cache.clear();
}

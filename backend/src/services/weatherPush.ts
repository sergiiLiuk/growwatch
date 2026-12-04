import { reportError } from '../monitoring';
import { PushSubscription, UserSettings } from '../models';
import { sendPushToUser } from './pushSender';
import { jobPushCopy, pushLocale, weatherPushCopy } from './pushCopy';
import { jobsForDay, openMeteoDays, type ForecastDay } from './greenhouseJobs';
import { resolveTimeZone, wallClock } from '../modules/reminders/schedule';
import { DEFAULT_FROST_THRESHOLD, DEFAULT_HEAT_THRESHOLD, DEFAULT_WIND_THRESHOLD, LEGACY_FALLBACK } from '../weatherDefaults';

/** Tomorrow's min/max; `days` (today first) adds the greenhouse jobs when there is no frost or heat. */
export interface EveningForecast { tomorrowMin: number; tomorrowMax: number; days?: ForecastDay[] }
export type ForecastFetcher = (lat: number, lng: number) => Promise<EveningForecast | null>;

/** Default fetcher: three days from Open-Meteo, so tomorrow's greenhouse jobs can be worked out too. */
export const openMeteoEvening: ForecastFetcher = async (lat, lng) => {
    const days = await openMeteoDays(lat, lng);
    if (!days || days.length < 2) return null;
    return { tomorrowMin: days[1].min, tomorrowMax: days[1].max, days };
};

const WINDOW_START = 18;
const WINDOW_END = 21;
let running = false;

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Evening-before frost/heat push: once per local day, between 18:00 and 21:00
 * in the user's zone, for users with a push subscription, weather warnings on
 * and a real saved location. Days with nothing to warn about are stamped too,
 * so each user is checked once per evening.
 */
export async function weatherPushTick(now: Date = new Date(), fetchForecast: ForecastFetcher = openMeteoEvening): Promise<void> {
    if (running) return;
    running = true;
    try {
        const subscribed = await PushSubscription.distinct('userId');
        if (subscribed.length === 0) return;
        const settings = await UserSettings.find({ userId: { $in: subscribed }, alertsEnabled: { $ne: false }, 'location.lat': { $exists: true, $ne: null } })
            .select('userId location timezone lastWeatherPushOn frostThreshold heatThreshold windThreshold locale alertsEnabled').lean();
        const cache = new Map<string, Promise<EveningForecast | null>>();

        for (const s of settings) {
            const loc: any = s.location;
            if (typeof loc?.lat !== 'number' || typeof loc?.lng !== 'number') continue;
            if (loc.lat === LEGACY_FALLBACK.lat && loc.lng === LEGACY_FALLBACK.lng) continue;
            const local = wallClock(now, resolveTimeZone(s.timezone));
            if (local.hour < WINDOW_START || local.hour >= WINDOW_END) continue;
            const today = `${local.year}-${pad(local.month)}-${pad(local.day)}`;
            if (s.lastWeatherPushOn === today) continue;

            const key = `${loc.lat.toFixed(2)},${loc.lng.toFixed(2)}`;
            if (!cache.has(key)) cache.set(key, fetchForecast(Number(loc.lat.toFixed(2)), Number(loc.lng.toFixed(2))));
            const forecast = await cache.get(key)!;
            if (!forecast) continue; // retry next tick

            const frost = forecast.tomorrowMin <= (s.frostThreshold ?? DEFAULT_FROST_THRESHOLD);
            const heat = forecast.tomorrowMax >= (s.heatThreshold ?? DEFAULT_HEAT_THRESHOLD);
            if (frost || heat) {
                const copy = frost
                    ? weatherPushCopy('frost', forecast.tomorrowMin, pushLocale(s.locale))
                    : weatherPushCopy('heat', forecast.tomorrowMax, pushLocale(s.locale));
                try {
                    await sendPushToUser(s.userId, { ...copy, tag: `weather-${today}`, url: '/forecast', data: { kind: frost ? 'frost' : 'heat' } });
                } catch (err) {
                    console.error('weather push failed:', err);
                    reportError(err, { source: 'weatherPush' });
                }
            } else if (forecast.days && forecast.days.length >= 2) {
                // No frost or heat: tomorrow's top greenhouse job, if any (still one push per evening).
                const job = jobsForDay(forecast.days, 1, {
                    frost: s.frostThreshold ?? DEFAULT_FROST_THRESHOLD,
                    heat: s.heatThreshold ?? DEFAULT_HEAT_THRESHOLD,
                    wind: (s as any).windThreshold ?? DEFAULT_WIND_THRESHOLD,
                })[0];
                if (job) {
                    try {
                        const copy = jobPushCopy(job.job, job.value, pushLocale(s.locale));
                        await sendPushToUser(s.userId, { ...copy, tag: `weather-${today}`, url: '/', data: { kind: `job-${job.job}` } });
                    } catch (err) {
                        console.error('greenhouse job push failed:', err);
                        reportError(err, { source: 'weatherPush' });
                    }
                }
            }
            await UserSettings.updateOne({ _id: (s as any)._id }, { $set: { lastWeatherPushOn: today } });
        }
    } finally {
        running = false;
    }
}

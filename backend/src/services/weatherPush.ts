import { reportError } from '../monitoring';
import { PushSubscription, UserSettings } from '../models';
import { sendPushToUser } from './pushSender';
import { pushLocale, weatherPushCopy } from './pushCopy';
import { resolveTimeZone, wallClock } from '../modules/reminders/schedule';
import { DEFAULT_FROST_THRESHOLD, DEFAULT_HEAT_THRESHOLD, LEGACY_FALLBACK } from '../weatherDefaults';

export type ForecastFetcher = (lat: number, lng: number) => Promise<{ tomorrowMin: number; tomorrowMax: number } | null>;

const WINDOW_START = 18;
const WINDOW_END = 21;
let running = false;

/** Open-Meteo daily min/max for tomorrow (index 1) in the location's own timezone. */
export const openMeteoTomorrow: ForecastFetcher = async (lat, lng) => {
    try {
        const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
            `&daily=temperature_2m_min,temperature_2m_max&forecast_days=2&timezone=auto`, { signal: AbortSignal.timeout(10_000) });
        if (!res.ok) return null;
        const d: any = await res.json();
        const min = d?.daily?.temperature_2m_min?.[1];
        const max = d?.daily?.temperature_2m_max?.[1];
        return typeof min === 'number' && typeof max === 'number' ? { tomorrowMin: min, tomorrowMax: max } : null;
    } catch {
        return null;
    }
};

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Evening-before frost/heat push: once per local day, between 18:00 and 21:00
 * in the user's zone, for users with a push subscription, weather warnings on
 * and a real saved location. Days with nothing to warn about are stamped too,
 * so each user is checked once per evening.
 */
export async function weatherPushTick(now: Date = new Date(), fetchForecast: ForecastFetcher = openMeteoTomorrow): Promise<void> {
    if (running) return;
    running = true;
    try {
        const subscribed = await PushSubscription.distinct('userId');
        if (subscribed.length === 0) return;
        const settings = await UserSettings.find({ userId: { $in: subscribed }, alertsEnabled: { $ne: false }, 'location.lat': { $exists: true, $ne: null } })
            .select('userId location timezone lastWeatherPushOn frostThreshold heatThreshold locale alertsEnabled').lean();
        const cache = new Map<string, Promise<{ tomorrowMin: number; tomorrowMax: number } | null>>();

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
            }
            await UserSettings.updateOne({ _id: (s as any)._id }, { $set: { lastWeatherPushOn: today } });
        }
    } finally {
        running = false;
    }
}

import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/services/pushSender', () => ({ sendPushToUser: vi.fn(async () => ({ sent: 1, pruned: 0, failed: 0, subscriptions: 1 })) }));
import { sendPushToUser } from '../src/services/pushSender';
import { weatherPushTick, type ForecastFetcher } from '../src/services/weatherPush';
import { tick } from '../src/services/reminderScheduler';
import { createUser } from './helpers';
import { PushSubscription, UserSettings } from '../src/models';

const send = vi.mocked(sendPushToUser);
// 17:30Z = 18:30 in Copenhagen (CET, December)
const EVENING = new Date('2026-12-01T17:30:00Z');
const fetcher = (min: number, max: number): ForecastFetcher => vi.fn(async () => ({ tomorrowMin: min, tomorrowMax: max }));

async function subscriber(email: string, settings: Record<string, unknown> = {}) {
    const u = await createUser(email);
    await PushSubscription.create({ userId: u.userId, endpoint: `https://push.example/${email}`, p256dh: 'k', auth: 'a' });
    await UserSettings.create({ userId: u.userId, timezone: 'Europe/Copenhagen', location: { lat: 56.15, lng: 10.21, city: 'Aarhus' }, ...settings });
    return u;
}
const stamp = async (userId: string) => (await UserSettings.findOne({ userId }).lean())?.lastWeatherPushOn;

describe('weatherPushTick', () => {
    beforeEach(() => send.mockClear());

    it('sends a frost push in the evening window and stamps the day', async () => {
        const u = await subscriber('a@test.dk');
        await weatherPushTick(EVENING, fetcher(1, 6));
        expect(send).toHaveBeenCalledTimes(1);
        expect(send.mock.calls[0][1]).toMatchObject({ title: '❄️ Frost i nat: ned til 1°C', url: '/forecast', tag: 'weather-2026-12-01' });
        expect(await stamp(u.userId)).toBe('2026-12-01');
    });

    it('uses English when the locale is en, and heat when hot', async () => {
        await subscriber('a@test.dk', { locale: 'en' });
        await weatherPushTick(EVENING, fetcher(15, 33));
        expect(send.mock.calls[0][1].title).toBe('🔥 Hot tomorrow: up to 33°C');
    });

    it('prefers frost when both apply and respects user thresholds', async () => {
        await subscriber('a@test.dk', { frostThreshold: 4, heatThreshold: 20 });
        await weatherPushTick(EVENING, fetcher(3, 25));
        expect(send.mock.calls[0][1].title).toContain('Frost');
    });

    it('stamps without sending when nothing crosses a threshold', async () => {
        const u = await subscriber('a@test.dk');
        await weatherPushTick(EVENING, fetcher(5, 20));
        expect(send).not.toHaveBeenCalled();
        expect(await stamp(u.userId)).toBe('2026-12-01');
    });

    it('sends once per local day', async () => {
        await subscriber('a@test.dk');
        await weatherPushTick(EVENING, fetcher(0, 5));
        await weatherPushTick(new Date('2026-12-01T19:00:00Z'), fetcher(0, 5));
        expect(send).toHaveBeenCalledTimes(1);
    });

    it('skips outside 18:00–21:00 local', async () => {
        await subscriber('a@test.dk');
        await weatherPushTick(new Date('2026-12-01T16:30:00Z'), fetcher(0, 5)); // 17:30 local
        await weatherPushTick(new Date('2026-12-01T20:30:00Z'), fetcher(0, 5)); // 21:30 local
        expect(send).not.toHaveBeenCalled();
    });

    it('skips users with warnings off, no location, the legacy fallback, or no subscription', async () => {
        await subscriber('off@test.dk', { alertsEnabled: false });
        await subscriber('noloc@test.dk', { location: null });
        await subscriber('legacy@test.dk', { location: { lat: 55.68, lng: 12.57 } });
        const nosub = await createUser('nosub@test.dk');
        await UserSettings.create({ userId: nosub.userId, timezone: 'Europe/Copenhagen', location: { lat: 56.15, lng: 10.21 } });
        await weatherPushTick(EVENING, fetcher(0, 5));
        expect(send).not.toHaveBeenCalled();
    });

    it('leaves the day unstamped when the forecast fails', async () => {
        const u = await subscriber('a@test.dk');
        await weatherPushTick(EVENING, vi.fn(async () => null));
        expect(send).not.toHaveBeenCalled();
        expect(await stamp(u.userId)).toBeUndefined();
    });

    it('fetches once per rounded location', async () => {
        await subscriber('a@test.dk');
        await subscriber('b@test.dk', { location: { lat: 56.151, lng: 10.209 } });
        const f = fetcher(0, 5);
        await weatherPushTick(EVENING, f);
        expect(f).toHaveBeenCalledTimes(1);
        expect(send).toHaveBeenCalledTimes(2);
    });

    it('still stamps the day when the push send fails', async () => {
        const u = await subscriber('a@test.dk');
        send.mockRejectedValueOnce(new Error('push down'));
        await weatherPushTick(EVENING, fetcher(0, 5));
        expect(await stamp(u.userId)).toBe('2026-12-01');
    });

    it('a failing weather tick does not break the reminder tick', async () => {
        await expect(tick(async () => { throw new Error('x'); })).resolves.toBeUndefined();
    });

    it('is driven by the reminder tick even when no reminders are due', async () => {
        const spy = vi.fn(async () => undefined);
        await tick(spy);
        expect(spy).toHaveBeenCalledTimes(1);
    });
});

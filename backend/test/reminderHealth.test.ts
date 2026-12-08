import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// No real Web Push: each test says what the push services answered.
vi.mock('../src/services/pushSender', () => ({
    sendPushToUser: vi.fn(async () => ({ sent: 1, pruned: 0, failed: 0, subscriptions: 1 })),
    isPushConfigured: vi.fn(() => true),
}));

import { sendPushToUser } from '../src/services/pushSender';
import { _resetSchedulerForTests, heartbeat, tick } from '../src/services/reminderScheduler';
import { createUser, exec, firstError } from './helpers';
import { PlantReminder, SchedulerStat } from '../src/models';

const send = vi.mocked(sendPushToUser);
const ADD = `mutation($name: String!) { addPlant(name: $name, type: MINT, plantedDate: "2026-04-01", count: 1) { id } }`;
const noWeather = async () => {};

async function dueReminder(hoursOverdue = 1) {
    const a = await createUser(`u${Math.random().toString(36).slice(2)}@test.dk`);
    const plantId = (await exec(ADD, { name: 'Mint' }, a)).data.addPlant.id;
    const due = new Date(Date.now() - hoursOverdue * 3_600_000);
    await PlantReminder.create({ plantId, userId: a.userId, actionType: 'water', intervalDays: 2, notifyTime: '08:00', nextDueAt: due, enabled: true });
    return { user: a, plantId };
}
const stamped = async (plantId: string) => (await PlantReminder.findOne({ plantId }).lean())!.lastNotifiedAt ?? null;
const today = async () => SchedulerStat.findOne({ day: new Date().toISOString().slice(0, 10) }).lean();

describe('reminder delivery outcomes', () => {
    beforeEach(() => { send.mockClear(); _resetSchedulerForTests(); });

    it('counts a delivered reminder and marks it sent', async () => {
        const { plantId } = await dueReminder();
        await tick(noWeather);
        expect(await stamped(plantId)).not.toBeNull();
        expect(await today()).toMatchObject({ notified: 1, sent: 1, undelivered: 0, failed: 0 });
    });

    it('marks a reminder of a user with no device as undelivered, not sent, and does not retry it', async () => {
        send.mockResolvedValueOnce({ sent: 0, pruned: 0, failed: 0, subscriptions: 0 });
        const { plantId } = await dueReminder();
        await tick(noWeather);
        expect(await stamped(plantId)).not.toBeNull();
        expect(await today()).toMatchObject({ notified: 0, undelivered: 1 });
    });

    it('leaves a reminder due when every send fails, so the next check retries it', async () => {
        send.mockResolvedValueOnce({ sent: 0, pruned: 0, failed: 1, subscriptions: 1 });
        const { plantId } = await dueReminder();
        await tick(noWeather);
        expect(await stamped(plantId)).toBeNull();
        expect(await today()).toBeNull(); // nothing final yet, only a retry

        await tick(noWeather); // the push service is back
        expect(await stamped(plantId)).not.toBeNull();
        expect(await today()).toMatchObject({ notified: 1 });
    });

    it('gives up on a reminder that has failed for more than 6 hours', async () => {
        send.mockResolvedValueOnce({ sent: 0, pruned: 0, failed: 1, subscriptions: 1 });
        const { plantId } = await dueReminder(7);
        await tick(noWeather);
        expect(await stamped(plantId)).not.toBeNull();
        expect(await today()).toMatchObject({ failed: 1, notified: 0 });
    });
});

describe('heartbeat', () => {
    const fetchMock = vi.fn(async () => new Response('OK'));
    beforeEach(() => { _resetSchedulerForTests(); fetchMock.mockClear(); vi.stubGlobal('fetch', fetchMock); });
    afterEach(() => { vi.unstubAllGlobals(); delete process.env.REMINDER_HEARTBEAT_URL; });

    it('does nothing when no URL is set', async () => {
        await heartbeat(true);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('pings after a check at most every 5 minutes, and pings /fail at once on an error', async () => {
        process.env.REMINDER_HEARTBEAT_URL = 'https://hc-ping.com/abc/';
        const t0 = Date.now();
        await heartbeat(true, t0);
        await heartbeat(true, t0 + 60_000);
        await heartbeat(false, t0 + 90_000);
        await heartbeat(true, t0 + 5 * 60_000 + 1);
        expect(fetchMock.mock.calls.map(c => String(c[0]))).toEqual([
            'https://hc-ping.com/abc/', 'https://hc-ping.com/abc/fail', 'https://hc-ping.com/abc/',
        ]);
    });

    it('a reminder check sends the heartbeat', async () => {
        process.env.REMINDER_HEARTBEAT_URL = 'https://hc-ping.com/abc';
        await tick(noWeather);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('a failed ping never breaks the reminder check', async () => {
        process.env.REMINDER_HEARTBEAT_URL = 'https://hc-ping.com/abc';
        fetchMock.mockRejectedValueOnce(new Error('offline'));
        await expect(tick(noWeather)).resolves.toBeUndefined();
    });
});

describe('adminReminderHealth', () => {
    const Q = `{ adminReminderHealth { lastPassAt retrying pushConfigured heartbeatConfigured devices usersWithPush days { day notified sent undelivered failed } } }`;
    beforeEach(() => _resetSchedulerForTests());

    it('is for superusers only', async () => {
        const u = await createUser('plain@test.dk');
        expect(firstError(await exec(Q, {}, u))).toBeTruthy();
    });

    it('shows the last check and the daily counts', async () => {
        await dueReminder();
        await tick(noWeather);
        const admin = await createUser('boss@test.dk', 'superuser');
        const h = (await exec(Q, {}, admin)).data.adminReminderHealth;
        expect(h.lastPassAt).toBeTruthy();
        expect(h.pushConfigured).toBe(true);
        expect(h.heartbeatConfigured).toBe(false);
        expect(h.days[0]).toMatchObject({ day: new Date().toISOString().slice(0, 10), notified: 1, sent: 1 });
    });
});

import { describe, expect, it, vi, beforeEach } from 'vitest';
vi.mock('../src/services/pushSender', () => ({ sendPushToUser: vi.fn(async () => ({ sent: 1, pruned: 0, failed: 0, subscriptions: 1 })) }));
import { sendPushToUser } from '../src/services/pushSender';
import { jobsForDay, cachedDays, clearJobsCache, type ForecastDay } from '../src/services/greenhouseJobs';
import { todaysJobs } from '../src/modules/jobs/resolvers';
import { weatherPushTick } from '../src/services/weatherPush';
import { createUser, exec } from './helpers';
import { PushSubscription, UserSettings } from '../src/models';

const T = { frost: 2, heat: 32, wind: 14 };
const day = (date: string, min: number, max: number, extra: Partial<ForecastDay> = {}): ForecastDay => ({ date, min, max, windMax: 4, weatherCode: 3, sunshine: 0, ...extra });

describe('jobsForDay', () => {
    it('opens the vents on a sunny warm day', () => {
        const days = [day('2027-05-01', 9, 21, { weatherCode: 1 }), day('2027-05-02', 10, 18)];
        expect(jobsForDay(days, 0, T)).toEqual([{ job: 'ventOpen', day: '2027-05-01', value: 21 }]);
    });
    it('counts long sunshine as sunny even with clouds in the code', () => {
        const days = [day('2027-05-01', 9, 19, { sunshine: 7 * 3600 }), day('2027-05-02', 10, 18)];
        expect(jobsForDay(days, 0, T)[0].job).toBe('ventOpen');
    });
    it('puts frost tonight first and drops the cold-night job then', () => {
        const days = [day('2027-04-10', 4, 19, { weatherCode: 0 }), day('2027-04-11', 1, 10)];
        expect(jobsForDay(days, 0, T).map(j => j.job)).toEqual(['closeUp', 'ventOpen']);
        expect(jobsForDay(days, 0, T)[0].value).toBe(1);
    });
    it('closes vents before a cold night after a warm day', () => {
        const days = [day('2027-04-10', 6, 20), day('2027-04-11', 5, 12)];
        expect(jobsForDay(days, 0, T)).toEqual([{ job: 'ventClose', day: '2027-04-10', value: 5 }]);
    });
    it('shades on hot days instead of the vent job, keeps at most two jobs, wind before heat', () => {
        const days = [day('2027-07-01', 18, 33, { weatherCode: 0, windMax: 15 }), day('2027-07-02', 7, 25)];
        expect(jobsForDay(days, 0, T).map(j => j.job)).toEqual(['windSecure', 'shadeWater']);
    });
    it('needs nothing on a mild cloudy day', () => {
        expect(jobsForDay([day('2027-06-01', 10, 16), day('2027-06-02', 11, 17)], 0, T)).toEqual([]);
    });
});

describe('todaysJobs', () => {
    it('picks today by date, uses saved thresholds, hides done jobs', () => {
        const days = [day('2027-05-01', 9, 21, { weatherCode: 1 }), day('2027-05-02', 9, 22, { weatherCode: 1 }), day('2027-05-03', 9, 15)];
        expect(todaysJobs(days, '2027-05-02', {}).map(j => j.day)).toEqual(['2027-05-02']);
        expect(todaysJobs(days, '2027-05-02', { heatThreshold: 20 }).map(j => j.job)).toEqual(['shadeWater']);
        expect(todaysJobs(days, '2027-05-02', {}, [{ job: 'ventOpen', day: '2027-05-02' }])).toEqual([]);
    });
});

describe('cachedDays', () => {
    it('fetches once per rounded location per hour and retries after a failure', async () => {
        clearJobsCache();
        const f = vi.fn(async () => [day('2027-05-01', 1, 2)]);
        await cachedDays(55.6812, 12.5712, f, 0);
        await cachedDays(55.6799, 12.5701, f, 1000);
        expect(f).toHaveBeenCalledTimes(1);
        await cachedDays(55.68, 12.57, f, 2 * 3600_000);
        expect(f).toHaveBeenCalledTimes(2);
        const failing = vi.fn(async () => null);
        await cachedDays(1, 1, failing, 0);
        await cachedDays(1, 1, failing, 1);
        expect(failing).toHaveBeenCalledTimes(2);
    });
});

describe('evening push with greenhouse jobs', () => {
    beforeEach(() => vi.mocked(sendPushToUser).mockClear());
    it('sends tomorrow’s top job when there is no frost or heat', async () => {
        const u = await createUser('a@test.dk');
        await PushSubscription.create({ userId: u.userId, endpoint: 'https://push.example/a', p256dh: 'k', auth: 'a' });
        await UserSettings.create({ userId: u.userId, locale: 'en', timezone: 'Europe/Copenhagen', location: { lat: 56.15, lng: 10.21 } });
        const days = [day('2027-05-01', 8, 15), day('2027-05-02', 9, 22, { weatherCode: 0 }), day('2027-05-03', 10, 20)];
        await weatherPushTick(new Date('2027-05-01T17:00:00Z'), async () => ({ tomorrowMin: 9, tomorrowMax: 22, days }));
        expect(vi.mocked(sendPushToUser).mock.calls[0][1]).toMatchObject({ title: '🌤️ Sunny tomorrow: up to 22°C', url: '/' });
    });
});

describe('greenhouseJobs API', () => {
    it('marks a job done for a day and undoes it', async () => {
        const u = await createUser('a@test.dk');
        const MARK = `mutation { markGreenhouseJobDone(job: ventOpen, day: "2027-05-01") }`;
        expect((await exec(MARK, {}, u)).data.markGreenhouseJobDone).toBe(true);
        expect((await UserSettings.findOne({ userId: u.userId }).lean())!.jobsDone).toEqual([{ job: 'ventOpen', day: '2027-05-01' }]);
        await exec(`mutation { unmarkGreenhouseJobDone(job: ventOpen, day: "2027-05-01") }`, {}, u);
        expect((await UserSettings.findOne({ userId: u.userId }).lean())!.jobsDone).toEqual([]);
    });
    it('returns no jobs without a saved location', async () => {
        const u = await createUser('a@test.dk');
        expect((await exec(`query { greenhouseJobs { job } }`, {}, u)).data.greenhouseJobs).toEqual([]);
    });
});

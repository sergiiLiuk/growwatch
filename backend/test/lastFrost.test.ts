import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LAST_FROST, estimateLastFrost, isValidLastFrost, lastFrostFromDaily } from '../src/services/lastFrost';
import { createUser, exec } from './helpers';

/** Daily series for given years where each year's last frost (min ≤ 0) falls on lastFrost[year] ("MM-DD"). */
function series(lastFrost: Record<string, string | null>) {
    const dates: string[] = [];
    const mins: number[] = [];
    for (const [year, last] of Object.entries(lastFrost)) {
        for (let m = 1; m <= 6; m++) {
            for (let d = 1; d <= 28; d++) {
                const md = `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                dates.push(`${year}-${md}`);
                mins.push(last !== null && md <= last ? -1 : 5);
            }
        }
    }
    return { dates, mins };
}

describe('lastFrostFromDaily', () => {
    it('takes the date by which 4 years in 5 were frost-free', () => {
        // Last frosts 01..10 May across 10 years: the 80% year is 8 May, so the safe date is 9 May.
        const years = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [String(2010 + i), `05-${String(i + 1).padStart(2, '0')}`]));
        const { dates, mins } = series(years);
        expect(lastFrostFromDaily(dates, mins)).toBe('05-09');
    });

    it('counts a year without spring frost as frost-free from January', () => {
        const { dates, mins } = series({ 2010: null, 2011: null, 2012: null, 2013: null, 2014: '04-10' });
        expect(lastFrostFromDaily(dates, mins)).toBe('01-01');
    });

    it('gives no estimate with fewer than 5 years', () => {
        const { dates, mins } = series({ 2010: '05-01', 2011: '05-02' });
        expect(lastFrostFromDaily(dates, mins)).toBeNull();
    });

    it('falls back (null) when fetching fails', async () => {
        expect(await estimateLastFrost(55.7, 9.5, async () => { throw new Error('down'); })).toBeNull();
    });

    it('accepts only January–June MM-DD dates', () => {
        expect(isValidLastFrost('05-10')).toBe(true);
        expect(isValidLastFrost('02-29')).toBe(true);
        expect(isValidLastFrost('07-01')).toBe(false);
        expect(isValidLastFrost('04-31')).toBe(false);
        expect(isValidLastFrost('5-10')).toBe(false);
    });
});

describe('Sow & plant settings', () => {
    afterEach(() => vi.unstubAllGlobals());

    const Q = `query { mySowingSettings { lastFrost lastFrostSource growingSetup } }`;

    it('uses the Danish default without a location, and remembers the setup answer', async () => {
        const a = await createUser('a@test.dk');
        expect((await exec(Q, {}, a)).data.mySowingSettings).toEqual({ lastFrost: DEFAULT_LAST_FROST, lastFrostSource: 'default', growingSetup: null });
        const res = await exec(`mutation { setGrowingSetup(setup: heated) { growingSetup } }`, {}, a);
        expect(res.data.setGrowingSetup.growingSetup).toBe('heated');
    });

    it('estimates from history once per location and caches it', async () => {
        const a = await createUser('a@test.dk');
        await exec(`mutation { updateUserSettings(location: { lat: 55.71, lng: 9.53, city: "Vejle" }) { name } }`, {}, a);
        const years = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [String(2010 + i), '04-20']));
        const { dates, mins } = series(years);
        const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ daily: { time: dates, temperature_2m_min: mins } }) }));
        vi.stubGlobal('fetch', fetchMock);
        expect((await exec(Q, {}, a)).data.mySowingSettings).toMatchObject({ lastFrost: '04-21', lastFrostSource: 'estimate' });
        await exec(Q, {}, a);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('says when spring frost is rare at the location (mild climate)', async () => {
        const a = await createUser('a@test.dk');
        await exec(`mutation { updateUserSettings(location: { lat: 37.39, lng: -5.98, city: "Sevilla" }) { name } }`, {}, a);
        const { dates, mins } = series(Object.fromEntries(Array.from({ length: 10 }, (_, i) => [String(2010 + i), null])));
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ daily: { time: dates, temperature_2m_min: mins } }) })));
        expect((await exec(Q, {}, a)).data.mySowingSettings).toMatchObject({ lastFrost: '03-01', lastFrostSource: 'mild' });
    });

    it("lets the grower set their own date, rejects bad ones, and clears back", async () => {
        const a = await createUser('a@test.dk');
        expect((await exec(`mutation { setLastFrostOverride(date: "05-20") { lastFrost lastFrostSource } }`, {}, a)).data.setLastFrostOverride)
            .toEqual({ lastFrost: '05-20', lastFrostSource: 'override' });
        expect((await exec(`mutation { setLastFrostOverride(date: "09-01") { lastFrost } }`, {}, a)).errors?.[0].message).toBe('Invalid date');
        expect((await exec(`mutation { setLastFrostOverride(date: null) { lastFrostSource } }`, {}, a)).data.setLastFrostOverride.lastFrostSource).toBe('default');
    });

    it('requires sign-in', async () => {
        expect((await exec(Q, {}, null)).errors?.[0].message).toBe('Unauthorized');
    });
});

import { describe, expect, it } from 'vitest';
import { printSchema } from 'graphql';
import { buildSchema } from '../src/graphql/schema';
import { createUser, exec } from './helpers';

describe('settings + plant fields after sensor removal', () => {
    const sdl = printSchema(buildSchema());

    it.each(['dailyLightHours', 'tempMin', 'tempMax', 'humidityMin', 'humidityMax', 'digestTime', 'digestEnabled'])(
        'schema no longer exposes %s', (field) => {
            expect(sdl).not.toContain(field);
        },
    );

    it('still saves weather thresholds', async () => {
        const a = await createUser('a@test.dk');
        const res = await exec(`mutation { updateUserSettings(frostThreshold: 1, alertsEnabled: false) { frostThreshold alertsEnabled } }`, {}, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.updateUserSettings).toEqual({ frostThreshold: 1, alertsEnabled: false });
        const read = await exec(`query { myUserSettings { frostThreshold alertsEnabled } }`, {}, a);
        expect(read.data.myUserSettings).toEqual({ frostThreshold: 1, alertsEnabled: false });
    });

    it('snoozes the Home reminder nudge for 14 days, per user', async () => {
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        expect((await exec(`query { myUserSettings { reminderNudgeSnoozedUntil } }`, {}, a)).data.myUserSettings.reminderNudgeSnoozedUntil).toBeNull();

        const before = Date.now();
        const res = await exec(`mutation { snoozeReminderNudge { reminderNudgeSnoozedUntil } }`, {}, a);
        expect(res.errors).toBeUndefined();
        const until = new Date(res.data.snoozeReminderNudge.reminderNudgeSnoozedUntil).getTime();
        const fourteenDays = 14 * 86_400_000;
        expect(until).toBeGreaterThanOrEqual(before + fourteenDays);
        expect(until).toBeLessThan(before + fourteenDays + 60_000);

        expect((await exec(`query { myUserSettings { reminderNudgeSnoozedUntil } }`, {}, b)).data.myUserSettings.reminderNudgeSnoozedUntil).toBeNull();
    });

    it('requires sign-in to snooze the nudge', async () => {
        const res = await exec(`mutation { snoozeReminderNudge { reminderNudgeSnoozedUntil } }`, {}, null);
        expect(res.errors?.[0].message).toBe('Unauthorized');
    });
});

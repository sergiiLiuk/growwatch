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

    it('hides the caught-up card until the given time, per user', async () => {
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        const until = new Date(Date.now() + 2 * 86_400_000).toISOString();
        const res = await exec(`mutation($u: String!) { hideCaughtUp(until: $u) { caughtUpHiddenUntil } }`, { u: until }, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.hideCaughtUp.caughtUpHiddenUntil).toBe(until);
        expect((await exec(`query { myUserSettings { caughtUpHiddenUntil } }`, {}, a)).data.myUserSettings.caughtUpHiddenUntil).toBe(until);
        expect((await exec(`query { myUserSettings { caughtUpHiddenUntil } }`, {}, b)).data.myUserSettings.caughtUpHiddenUntil).toBeNull();
    });

    it('caps how far ahead the caught-up card can be hidden, and rejects a bad date', async () => {
        const a = await createUser('a@test.dk');
        const far = new Date(Date.now() + 1000 * 86_400_000).toISOString();
        const res = await exec(`mutation($u: String!) { hideCaughtUp(until: $u) { caughtUpHiddenUntil } }`, { u: far }, a);
        expect(new Date(res.data.hideCaughtUp.caughtUpHiddenUntil).getTime()).toBeLessThanOrEqual(Date.now() + 366 * 86_400_000);
        const bad = await exec(`mutation { hideCaughtUp(until: "soon") { caughtUpHiddenUntil } }`, {}, a);
        expect(bad.errors?.[0].message).toBe('Invalid date');
    });

    it('remembers "Not now" on the Plants beds card, per user', async () => {
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        expect((await exec(`query { myUserSettings { bedsNudgeDismissedAt } }`, {}, a)).data.myUserSettings.bedsNudgeDismissedAt).toBeNull();
        const res = await exec(`mutation { dismissBedsNudge { bedsNudgeDismissedAt } }`, {}, a);
        expect(res.errors).toBeUndefined();
        expect(res.data.dismissBedsNudge.bedsNudgeDismissedAt).not.toBeNull();
        expect((await exec(`query { myUserSettings { bedsNudgeDismissedAt } }`, {}, a)).data.myUserSettings.bedsNudgeDismissedAt).not.toBeNull();
        expect((await exec(`query { myUserSettings { bedsNudgeDismissedAt } }`, {}, b)).data.myUserSettings.bedsNudgeDismissedAt).toBeNull();
    });

    it('requires sign-in to snooze the nudge', async () => {
        const res = await exec(`mutation { snoozeReminderNudge { reminderNudgeSnoozedUntil } }`, {}, null);
        expect(res.errors?.[0].message).toBe('Unauthorized');
    });
});

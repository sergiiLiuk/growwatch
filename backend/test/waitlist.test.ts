import { describe, expect, it } from 'vitest';
import { createUser, exec, firstError } from './helpers';
import { User, UserSettings, WaitlistEntry } from '../src/models';
import { hashPassword } from '../src/auth';

const JOIN = `mutation($f: ProFeature) { joinWaitlist(topFeature: $f) { joinedAt topFeature } }`;
const MINE = `query { myWaitlist { joinedAt topFeature } }`;

describe('waitlist', () => {
    it('joins and reads back', async () => {
        const u = await createUser('a@test.dk');
        const res = await exec(JOIN, { f: 'photos' }, u);
        expect(res.errors).toBeUndefined();
        expect(res.data.joinWaitlist.topFeature).toBe('photos');
        expect(typeof res.data.joinWaitlist.joinedAt).toBe('string');
        const mine = await exec(MINE, {}, u);
        expect(mine.data.myWaitlist).toEqual(res.data.joinWaitlist);
    });

    it('re-joining keeps joinedAt and changes topFeature', async () => {
        const u = await createUser('a@test.dk');
        const first = await exec(JOIN, { f: 'photos' }, u);
        const second = await exec(JOIN, { f: 'ai' }, u);
        expect(second.data.joinWaitlist.joinedAt).toBe(first.data.joinWaitlist.joinedAt);
        expect(second.data.joinWaitlist.topFeature).toBe('ai');
        expect(await WaitlistEntry.countDocuments({ userId: u.userId })).toBe(1);
    });

    it('keeps every picked feature, without duplicates', async () => {
        const u = await createUser('a@test.dk');
        const res = await exec(`mutation { joinWaitlist(features: [report, photos, report]) { topFeature features } }`, {}, u);
        expect(res.data.joinWaitlist).toEqual({ topFeature: 'report', features: ['report', 'photos'] });
        const none = await exec(`mutation { joinWaitlist(features: []) { topFeature features } }`, {}, u);
        expect(none.data.joinWaitlist).toEqual({ topFeature: null, features: [] });
    });

    it('stores null when no feature is chosen', async () => {
        const u = await createUser('a@test.dk');
        const res = await exec(`mutation { joinWaitlist { topFeature } }`, {}, u);
        expect(res.data.joinWaitlist.topFeature).toBeNull();
    });

    it('records the locale from settings', async () => {
        const u = await createUser('a@test.dk');
        await UserSettings.create({ userId: u.userId, locale: 'en' });
        await exec(JOIN, { f: 'ai' }, u);
        expect((await WaitlistEntry.findOne({ userId: u.userId }).lean())!.locale).toBe('en');
    });

    it('leaves the waitlist', async () => {
        const u = await createUser('a@test.dk');
        await exec(JOIN, { f: 'ai' }, u);
        const res = await exec(`mutation { leaveWaitlist }`, {}, u);
        expect(res.data.leaveWaitlist).toBe(true);
        expect((await exec(MINE, {}, u)).data.myWaitlist).toBeNull();
    });

    it("does not show another user's entry", async () => {
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        await exec(JOIN, { f: 'ai' }, a);
        expect((await exec(MINE, {}, b)).data.myWaitlist).toBeNull();
    });

    it('is removed when the account is deleted', async () => {
        const u = await createUser('a@test.dk');
        await User.updateOne({ _id: u.userId }, { passwordHash: await hashPassword('secret-123') });
        await exec(JOIN, { f: 'ai' }, u);
        const res = await exec(`mutation { deleteMyAccount(password: "secret-123") }`, {}, u);
        expect(res.errors).toBeUndefined();
        expect(await WaitlistEntry.countDocuments({ userId: u.userId })).toBe(0);
    });

    it('is included in the data export', async () => {
        const u = await createUser('a@test.dk');
        await exec(JOIN, { f: 'report' }, u);
        const res = await exec(`query { exportMyData }`, {}, u);
        const data = JSON.parse(res.data.exportMyData);
        expect(data.waitlist.topFeature).toBe('report');
    });

    it('stores a trimmed wish, and clears it when re-joined without one', async () => {
        const u = await createUser('a@test.dk');
        const W = `mutation($f: ProFeature, $w: String) { joinWaitlist(topFeature: $f, wish: $w) { wish } }`;
        const res = await exec(W, { f: 'ai', w: '  Frost alerts per bed  ' }, u);
        expect(res.errors).toBeUndefined();
        expect(res.data.joinWaitlist.wish).toBe('Frost alerts per bed');
        expect((await exec(`query { myWaitlist { wish } }`, {}, u)).data.myWaitlist.wish).toBe('Frost alerts per bed');
        expect((await exec(W, { f: 'ai', w: '   ' }, u)).data.joinWaitlist.wish).toBeNull();
    });

    it('rejects a wish longer than 500 characters', async () => {
        const u = await createUser('a@test.dk');
        const W = `mutation($w: String) { joinWaitlist(wish: $w) { wish } }`;
        expect(firstError(await exec(W, { w: 'x'.repeat(501) }, u))).toBe('pro.wishTooLong');
        expect(await WaitlistEntry.countDocuments({ userId: u.userId })).toBe(0);
    });

    it('requires sign-in', async () => {
        expect(firstError(await exec(JOIN, { f: 'ai' }, null))).toBe('Unauthorized');
        expect(firstError(await exec(MINE, {}, null))).toBe('Unauthorized');
        expect(firstError(await exec(`mutation { leaveWaitlist }`, {}, null))).toBe('Unauthorized');
    });
});

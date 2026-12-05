import { describe, expect, it } from 'vitest';
import { UsageDaily } from '../src/models';
import { createUser, exec } from './helpers';
import { cascadeDeleteUser } from '../src/modules/account/resolvers';

const TRACK = `mutation($e: [String!]!) { trackUsage(events: $e) }`;
const REPORT = `query { adminUsage(days: 7) { activeUsers items { name count users } } }`;

describe('usage events', () => {
    it('counts known events per day and per user, and ignores unknown ones', async () => {
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        expect((await exec(TRACK, { e: ['page.sow', 'page.sow', 'sow.sowTap', 'hack.me'] }, a)).data.trackUsage).toBe(true);
        await exec(TRACK, { e: ['page.sow'] }, b);
        const docs = await UsageDaily.find({}).lean();
        expect(docs.map(d => d.name).sort()).toEqual(['page.sow', 'sow.sowTap']);
        const sow = docs.find(d => d.name === 'page.sow')!;
        expect(sow.count).toBe(3);
        expect(sow.users.length).toBe(2);
    });

    it('needs sign-in to record, and superuser to read', async () => {
        expect((await exec(TRACK, { e: ['page.home'] }, null)).errors?.[0].message).toBe('Unauthorized');
        const a = await createUser('a@test.dk');
        expect((await exec(REPORT, {}, a)).errors?.[0].message).toMatch(/superuser/);
    });

    it('reports users and counts per event for the period, most used first', async () => {
        const admin = await createUser('admin@test.dk', 'superuser');
        const a = await createUser('a@test.dk');
        const b = await createUser('b@test.dk');
        await exec(TRACK, { e: ['page.home', 'page.home', 'page.sow'] }, a);
        await exec(TRACK, { e: ['page.home'] }, b);
        const r = (await exec(REPORT, {}, admin)).data.adminUsage;
        expect(r.activeUsers).toBe(2);
        expect(r.items[0]).toEqual({ name: 'page.home', count: 3, users: 2 });
        expect(r.items).toContainEqual({ name: 'page.sow', count: 1, users: 1 });
    });

    it('drops a deleted account from the user lists', async () => {
        const a = await createUser('a@test.dk');
        await exec(TRACK, { e: ['page.home'] }, a);
        await cascadeDeleteUser(a.userId);
        const doc = await UsageDaily.findOne({ name: 'page.home' }).lean();
        expect(doc!.users).toEqual([]);
    });
});

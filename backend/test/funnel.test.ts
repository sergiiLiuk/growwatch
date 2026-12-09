import { describe, expect, it } from 'vitest';
import { computeFunnel } from '../src/modules/admin/funnel';
import { Plant, PlantAction, User, WaitlistEntry } from '../src/models';

const NOW = new Date('2026-12-01T12:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const after = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

async function user(email: string, created: Date, role = 'user') {
    const u = await User.collection.insertOne({ email, passwordHash: 'x', role, subscriptionTier: 'free', emailVerified: true, createdAt: created, updatedAt: created });
    return u.insertedId.toString();
}
const plant = (userId: string, at: Date) => Plant.collection.insertOne({ userId, name: 'P', type: 'TOMATO', plantedDate: at, count: 1, createdAt: at, updatedAt: at });
const action = (userId: string, at: Date) => PlantAction.collection.insertOne({ userId, plantId: 'p', type: 'water', createdAt: at, updatedAt: at });

describe('computeFunnel', () => {
    it('counts sign-ups, activation, retention and pro interest with maturity windows', async () => {
        // A: 40 days old, activated (plant+action day 1), retained (action day 22), on waitlist
        const a = await user('a@t.dk', daysAgo(40));
        await plant(a, after(daysAgo(40), 1)); await action(a, after(daysAgo(40), 1)); await action(a, after(daysAgo(40), 22));
        await WaitlistEntry.create({ userId: a, joinedAt: NOW, consentAt: NOW, topFeature: 'photos' });
        // B: 40 days old, plant but no action within 7 days -> not activated
        const b = await user('b@t.dk', daysAgo(40));
        await plant(b, after(daysAgo(40), 2)); await action(b, after(daysAgo(40), 9));
        // C: 10 days old, activated, retention pending
        const c = await user('c@t.dk', daysAgo(10));
        await plant(c, after(daysAgo(10), 0.1)); await action(c, after(daysAgo(10), 0.2));
        // D: 3 days old -> activation pending
        await user('d@t.dk', daysAgo(3));
        // excluded role
        await user('s@t.dk', daysAgo(40), 'superuser');

        const f = await computeFunnel(NOW);
        expect(f.signups).toBe(4);
        expect(f.activation).toEqual({ count: 2, of: 3, pending: 1, target: 0.4 });
        expect(f.retention).toEqual({ count: 1, of: 1, pending: 1, target: 0.25 });
        expect(f.proInterest).toEqual({ count: 1, of: 1, pending: 0, target: 0.2 });
        expect(f.topFeatures).toEqual([{ feature: 'photos', count: 1 }]);
        expect(f.wishes).toEqual([]);
    });

    it('lists waitlist wishes, newest first, skipping empty ones', async () => {
        await WaitlistEntry.create({ userId: 'u1', joinedAt: daysAgo(5), consentAt: daysAgo(5), wish: 'Older wish', locale: 'da' });
        await WaitlistEntry.create({ userId: 'u2', joinedAt: daysAgo(1), consentAt: daysAgo(1), wish: 'Newer wish', locale: 'en' });
        await WaitlistEntry.create({ userId: 'u3', joinedAt: daysAgo(2), consentAt: daysAgo(2) });
        const f = await computeFunnel(NOW);
        expect(f.wishes).toEqual([
            { text: 'Newer wish', joinedAt: daysAgo(1).toISOString(), locale: 'en' },
            { text: 'Older wish', joinedAt: daysAgo(5).toISOString(), locale: 'da' },
        ]);
    });

    it('starts at FUNNEL_START when given', async () => {
        await user('old@t.dk', daysAgo(60));
        await user('new@t.dk', daysAgo(5));
        const f = await computeFunnel(NOW, daysAgo(30));
        expect(f.signups).toBe(1);
        expect(f.start).toBe(daysAgo(30).toISOString());
    });

    it('defaults start to the earliest counted account', async () => {
        await user('old@t.dk', daysAgo(60));
        await user('new@t.dk', daysAgo(5));
        expect((await computeFunnel(NOW)).start).toBe(daysAgo(60).toISOString());
    });

    it('lists "no answer" waitlist entries with a null feature', async () => {
        await WaitlistEntry.create({ userId: 'x', joinedAt: NOW, consentAt: NOW, topFeature: null });
        expect((await computeFunnel(NOW)).topFeatures).toEqual([{ feature: null, count: 1 }]);
    });

    it('counts each of several picked features once', async () => {
        await WaitlistEntry.create({ userId: 'x', joinedAt: NOW, consentAt: NOW, topFeature: 'report', features: ['report', 'photos'] });
        await WaitlistEntry.create({ userId: 'y', joinedAt: NOW, consentAt: NOW, topFeature: 'photos' });
        expect((await computeFunnel(NOW)).topFeatures).toEqual([{ feature: 'photos', count: 2 }, { feature: 'report', count: 1 }]);
    });

    it('handles no users', async () => {
        const f = await computeFunnel(NOW);
        expect(f.signups).toBe(0);
        expect(f.activation.of).toBe(0);
    });
});

describe('adminFunnel', () => {
    it('is superuser-only', async () => {
        const { createUser, exec, firstError } = await import('./helpers');
        const u = await createUser('u@test.dk');
        const s = await createUser('s@test.dk', 'superuser');
        const q = `query { adminFunnel { start signups activation { count of pending target } topFeatures { feature count } } }`;
        expect(firstError(await exec(q, {}, u))).toBe('Forbidden: superuser only');
        const res = await exec(q, {}, s);
        expect(res.errors).toBeUndefined();
        expect(res.data.adminFunnel.signups).toBe(1);
    });
});

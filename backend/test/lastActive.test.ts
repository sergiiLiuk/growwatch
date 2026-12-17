import { describe, expect, it } from 'vitest';
import { touchLastActive } from '../src/lastActive';
import { createUser, exec } from './helpers';
import { User } from '../src/models';

describe('touchLastActive', () => {
    it('writes at most once per 5 minutes', async () => {
        const u = await createUser('a@test.dk');
        const t0 = new Date('2026-12-01T10:00:00Z');
        await touchLastActive(u.userId, t0);
        await touchLastActive(u.userId, new Date('2026-12-01T10:04:59Z'));
        expect((await User.findById(u.userId).lean())!.lastActiveAt!.toISOString()).toBe(t0.toISOString());
        const t1 = new Date('2026-12-01T10:05:00Z');
        await touchLastActive(u.userId, t1);
        expect((await User.findById(u.userId).lean())!.lastActiveAt!.toISOString()).toBe(t1.toISOString());
    });

    it('is exposed on the admin user list', async () => {
        const admin = await createUser('admin@test.dk', 'superuser');
        const u = await createUser('b@test.dk');
        const t = new Date('2026-12-01T10:00:00Z');
        await touchLastActive(u.userId, t);
        const res = await exec(`query { allUsers { email lastActiveAt } }`, {}, admin);
        const rows = res.data.allUsers as { email: string; lastActiveAt: string | null }[];
        expect(rows.find(r => r.email === 'b@test.dk')!.lastActiveAt).toBe(t.toISOString());
        expect(rows.find(r => r.email === 'admin@test.dk')!.lastActiveAt).toBeNull();
    });
});

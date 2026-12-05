import { describe, expect, it } from 'vitest';
import { createUser, exec } from './helpers';

const UPDATE = `mutation($userId: String!, $email: String, $role: String, $tier: String) {
  adminUpdateUser(userId: $userId, email: $email, role: $role, tier: $tier) { email role subscriptionTier }
}`;

describe('adminUpdateUser', () => {
    it('changes the role when other fields are sent as null (as the Admin page does)', async () => {
        const admin = await createUser('admin@test.dk', 'superuser');
        const a = await createUser('a@test.dk');
        const res = await exec(UPDATE, { userId: a.userId, email: 'a@test.dk', role: 'superuser', tier: null }, admin);
        expect(res.errors).toBeUndefined();
        expect(res.data.adminUpdateUser).toEqual({ email: 'a@test.dk', role: 'superuser', subscriptionTier: 'pro' });
        const back = await exec(UPDATE, { userId: a.userId, email: null, role: 'user', tier: null }, admin);
        expect(back.data.adminUpdateUser.role).toBe('user');
    });

    it('rejects an unknown role or tier, and a duplicate email', async () => {
        const admin = await createUser('admin@test.dk', 'superuser');
        const a = await createUser('a@test.dk');
        await createUser('b@test.dk');
        expect((await exec(UPDATE, { userId: a.userId, role: 'demo' }, admin)).errors?.[0].message).toBe('Invalid role');
        expect((await exec(UPDATE, { userId: a.userId, tier: 'gold' }, admin)).errors?.[0].message).toBe('Invalid tier');
        expect((await exec(UPDATE, { userId: a.userId, email: 'b@test.dk' }, admin)).errors?.[0].message).toBe('A user with that email already exists');
    });

    it('protects against locking out the last superuser', async () => {
        const admin = await createUser('admin@test.dk', 'superuser');
        expect((await exec(UPDATE, { userId: admin.userId, role: 'user' }, admin)).errors?.[0].message).toBe('Cannot demote your own superuser account');
    });

    it('is for superusers only', async () => {
        const a = await createUser('a@test.dk');
        expect((await exec(UPDATE, { userId: a.userId, role: 'superuser' }, a)).errors?.[0].message).toMatch(/superuser/);
    });
});

import { describe, expect, it } from 'vitest';
import { signToken } from '../src/auth';
import { User } from '../src/models';
import { forgetAccount, userFromAuthHeader } from '../src/graphql/authContext';
import { cascadeDeleteUser } from '../src/modules/account/resolvers';
import { createUser } from './helpers';

const header = (u: { userId: string; email: string; role: string }) => `Bearer ${signToken(u)}`;

describe('userFromAuthHeader', () => {
    it('accepts a valid token for an existing account', async () => {
        const a = await createUser('a@test.dk');
        expect((await userFromAuthHeader(header(a)))?.userId).toBe(a.userId);
    });

    it('signs out a deleted account at once, even with a valid token', async () => {
        const a = await createUser('a@test.dk');
        expect(await userFromAuthHeader(header(a))).not.toBeNull();
        await cascadeDeleteUser(a.userId);
        expect(await userFromAuthHeader(header(a))).toBeNull();
    });

    it('takes the role from the database, not the token', async () => {
        const a = await createUser('a@test.dk', 'superuser');
        const token = header(a);
        await User.updateOne({ _id: a.userId }, { role: 'user' });
        forgetAccount(a.userId);
        expect((await userFromAuthHeader(token))?.role).toBe('user');
    });

    it('rejects missing, malformed and forged tokens', async () => {
        expect(await userFromAuthHeader(undefined)).toBeNull();
        expect(await userFromAuthHeader('Bearer nonsense')).toBeNull();
        expect(await userFromAuthHeader(header({ userId: 'not-an-id', email: 'x', role: 'user' }))).toBeNull();
    });
});

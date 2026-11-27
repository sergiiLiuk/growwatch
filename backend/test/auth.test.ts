import { beforeEach, describe, expect, it, vi } from 'vitest';
import { exec } from './helpers';
import { User } from '../src/models';
import { hashPassword } from '../src/auth';

// Replace only the verification sender; everything else in the module stays real.
vi.mock('../src/services/emailSender', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../src/services/emailSender')>();
    return { ...actual, sendEmailVerificationEmail: vi.fn(async () => undefined) };
});

import { sendEmailVerificationEmail } from '../src/services/emailSender';

const LOGIN = `mutation($email: String!, $password: String!) {
  login(email: $email, password: $password) { token email emailVerified }
}`;
const REGISTER = `mutation($email: String!, $password: String!, $locale: String) {
  register(email: $email, password: $password, locale: $locale) { token emailVerified }
}`;

const sender = vi.mocked(sendEmailVerificationEmail);

describe('sign-in and sign-up (pass 3A)', () => {
    beforeEach(() => sender.mockClear());

    it('lets an unverified user log in', async () => {
        await User.create({
            email: 'new@test.dk', passwordHash: await hashPassword('secret123'),
            role: 'user', subscriptionTier: 'free', emailVerified: false,
        });
        const res = await exec(LOGIN, { email: 'new@test.dk', password: 'secret123' });
        expect(res.errors).toBeUndefined();
        expect(res.data.login).toMatchObject({ email: 'new@test.dk', emailVerified: false });
        expect(typeof res.data.login.token).toBe('string');
    });

    it('sends the verification email in the sign-up language', async () => {
        const res = await exec(REGISTER, { email: 'en@test.dk', password: 'secret123', locale: 'en' });
        expect(res.errors).toBeUndefined();
        expect(res.data.register.emailVerified).toBe(false);
        // The email is sent without blocking the mutation, so wait for it.
        await vi.waitFor(() => expect(sender).toHaveBeenCalledTimes(1));
        expect(sender.mock.calls[0][0]).toBe('en@test.dk');
        expect(sender.mock.calls[0][2]).toBe('en');
    });

    it('falls back to Danish without a locale', async () => {
        const res = await exec(REGISTER, { email: 'da@test.dk', password: 'secret123' });
        expect(res.errors).toBeUndefined();
        await vi.waitFor(() => expect(sender).toHaveBeenCalledTimes(1));
        expect(sender.mock.calls[0][2]).toBe('da');
    });

    it('falls back to Danish for an unsupported locale', async () => {
        const res = await exec(REGISTER, { email: 'de@test.dk', password: 'secret123', locale: 'de' });
        expect(res.errors).toBeUndefined();
        await vi.waitFor(() => expect(sender).toHaveBeenCalledTimes(1));
        expect(sender.mock.calls[0][2]).toBe('da');
    });
});

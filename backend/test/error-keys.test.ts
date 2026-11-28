import { describe, expect, it } from 'vitest';
import crypto from 'crypto';
import { PasswordResetToken } from '../src/models';
import { createUser, exec } from './helpers';

const first = (res: any) => res.errors?.[0]?.message;

describe('user-facing errors are translation keys', () => {
    it('plant.notFound', async () => {
        const a = await createUser('a@test.dk');
        expect(first(await exec(`mutation { setPlantArchived(id: "000000000000000000000000", archived: true) { id } }`, {}, a))).toBe('plant.notFound');
    });
    it('auth.passwordTooShort and auth.emailTaken', async () => {
        expect(first(await exec(`mutation { register(email: "x@test.dk", password: "short") { token } }`, {}))).toBe('auth.passwordTooShort');
        await createUser('taken@test.dk');
        expect(first(await exec(`mutation { register(email: "taken@test.dk", password: "longenough1") { token } }`, {}))).toBe('auth.emailTaken');
    });
    it('auth.linkInvalid for an unknown reset token', async () => {
        expect(first(await exec(`mutation { resetPassword(token: "nope", newPassword: "longenough1") }`, {}))).toBe('auth.linkInvalid');
    });
    it('auth.linkExpired for an expired reset token', async () => {
        const u = await createUser('exp@test.dk');
        const raw = 'expired-token-123';
        await PasswordResetToken.create({ userId: u.userId, tokenHash: crypto.createHash('sha256').update(raw).digest('hex'), expiresAt: new Date(Date.now() - 1000) });
        expect(first(await exec(`mutation($t: String!) { resetPassword(token: $t, newPassword: "longenough1") }`, { t: raw }))).toBe('auth.linkExpired');
    });
});

import { describe, expect, it } from 'vitest';
import { exec, firstError, TestUser } from './helpers';
import { User, Plant } from '../src/models';
import { hashPassword } from '../src/auth';

const DELETE = `mutation($password: String, $confirmEmail: String) {
  deleteMyAccount(password: $password, confirmEmail: $confirmEmail)
}`;
const HAS_PASSWORD = `query { myAccountHasPassword }`;

async function makeUser(email: string, password: string | null): Promise<TestUser> {
  const u = await User.create({
    email,
    passwordHash: password ? await hashPassword(password) : '',
    ...(password ? {} : { googleId: 'g-' + email }),
    role: 'user',
    subscriptionTier: 'free',
    emailVerified: true,
  });
  return { userId: u._id.toString(), email, role: 'user' };
}

describe('account deletion', () => {
  it('reports whether the account has a password', async () => {
    const withPw = await makeUser('pw@test.dk', 'secret-123');
    const google = await makeUser('google@test.dk', null);
    expect((await exec(HAS_PASSWORD, {}, withPw)).data.myAccountHasPassword).toBe(true);
    expect((await exec(HAS_PASSWORD, {}, google)).data.myAccountHasPassword).toBe(false);
  });

  it('deletes a password account when the password is right', async () => {
    const u = await makeUser('pw@test.dk', 'secret-123');
    const res = await exec(DELETE, { password: 'secret-123' }, u);
    expect(res.errors).toBeUndefined();
    expect(res.data.deleteMyAccount).toBe(true);
    expect(await User.countDocuments({ email: 'pw@test.dk' })).toBe(0);
  });

  it('rejects a wrong or missing password for a password account', async () => {
    const u = await makeUser('pw@test.dk', 'secret-123');
    expect(firstError(await exec(DELETE, { password: 'nope' }, u))).toBe('auth.invalidPassword');
    expect(firstError(await exec(DELETE, {}, u))).toBe('auth.invalidPassword');
    expect(firstError(await exec(DELETE, { confirmEmail: 'pw@test.dk' }, u))).toBe('auth.invalidPassword');
    expect(await User.countDocuments({ email: 'pw@test.dk' })).toBe(1);
  });

  it('deletes a passwordless account when the email is typed, ignoring case and spaces', async () => {
    const u = await makeUser('google@test.dk', null);
    await Plant.create({ userId: u.userId, name: 'Basil', type: 'BASIL', plantedDate: new Date('2026-04-01'), count: 1 });
    const res = await exec(DELETE, { confirmEmail: '  Google@Test.dk ' }, u);
    expect(res.errors).toBeUndefined();
    expect(res.data.deleteMyAccount).toBe(true);
    expect(await User.countDocuments({ email: 'google@test.dk' })).toBe(0);
    expect(await Plant.countDocuments({ userId: u.userId })).toBe(0);
  });

  it('rejects a wrong or missing email for a passwordless account', async () => {
    const u = await makeUser('google@test.dk', null);
    expect(firstError(await exec(DELETE, { confirmEmail: 'other@test.dk' }, u))).toBe('account.emailMismatch');
    expect(firstError(await exec(DELETE, {}, u))).toBe('account.emailMismatch');
    expect(firstError(await exec(DELETE, { password: 'anything' }, u))).toBe('account.emailMismatch');
    expect(await User.countDocuments({ email: 'google@test.dk' })).toBe(1);
  });

  it('requires the password for a linked account (password and Google), not just the email', async () => {
    const u = await makeUser('linked@test.dk', 'secret-123');
    await User.updateOne({ email: 'linked@test.dk' }, { googleId: 'g-linked' });
    expect(firstError(await exec(DELETE, { confirmEmail: 'linked@test.dk' }, u))).toBe('auth.invalidPassword');
    expect(await User.countDocuments({ email: 'linked@test.dk' })).toBe(1);
    const res = await exec(DELETE, { password: 'secret-123' }, u);
    expect(res.data.deleteMyAccount).toBe(true);
    expect(await User.countDocuments({ email: 'linked@test.dk' })).toBe(0);
  });

  it('rejects anonymous myAccountHasPassword', async () => {
    expect(firstError(await exec(HAS_PASSWORD, {}, null))).toBe('Unauthorized');
  });

  it('rejects anonymous callers', async () => {
    expect(firstError(await exec(DELETE, { password: 'x' }, null))).toBe('Unauthorized');
  });
});

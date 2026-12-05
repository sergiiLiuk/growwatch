import { describe, expect, it } from 'vitest';
import { isDeliverableEmail, maskEmail } from '../src/services/emailAddress';
import { createUser, exec, firstError } from './helpers';

describe('isDeliverableEmail', () => {
    it.each(['a@test.dk', 'first.last+garden@sub.example.co.uk', "o'brien@example.com", 'x_1-2@xn--bcher-kva.example', 'a@example.xn--p1ai'])(
        'accepts %s', e => expect(isDeliverableEmail(e)).toBe(true));

    it.each(['plain', 'a@b', 'a@@test.dk', 'a @test.dk', '.a@test.dk', 'a.@test.dk', 'a..b@test.dk', 'a@test.dk.', 'a@test,dk', 'a@test.dk,',
        'søren@test.dk', 'a@æble.dk', 'a@-test.dk', 'a@test.d', 'a@test..dk', '<a@test.dk>', `${'a'.repeat(65)}@test.dk`])(
            'rejects %s', e => expect(isDeliverableEmail(e)).toBe(false));

    it('masks addresses for logs', () => {
        expect(maskEmail('grower@example.dk')).toBe('g***@example.dk');
        expect(maskEmail('super')).toBe('***');
    });
});

describe('sign-up and admin edit use the same rule', () => {
    it('rejects an address the email service would not accept', async () => {
        const res = await exec(`mutation { register(email: "support@growwatch.dk.", password: "testpass123") { token } }`, {}, null);
        expect(firstError(res)).toBe('auth.invalidEmail');
        const admin = await createUser('admin@test.dk', 'superuser');
        const a = await createUser('a@test.dk');
        const upd = await exec(`mutation($id: String!) { adminUpdateUser(userId: $id, email: "søren@test.dk") { email } }`, { id: a.userId }, admin);
        expect(firstError(upd)).toBe('auth.invalidEmail');
    });
});

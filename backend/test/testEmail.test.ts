import { afterEach, describe, expect, it, vi } from 'vitest';
import { createUser, exec, firstError } from './helpers';

const Q = `mutation { sendTestEmail }`;

describe('sendTestEmail', () => {
    afterEach(() => {
        delete process.env.RESEND_API_KEY;
        vi.resetModules();
        vi.doUnmock('resend');
    });

    it('reports stub mode when RESEND_API_KEY is unset', async () => {
        delete process.env.RESEND_API_KEY;
        const s = await createUser('s@test.dk', 'superuser');
        const res = await exec(Q, {}, s);
        expect(res.errors).toBeUndefined();
        expect(res.data.sendTestEmail).toBe('stub');
    });

    it('rejects normal users', async () => {
        const u = await createUser('u@test.dk');
        expect(firstError(await exec(Q, {}, u))).toBe('Forbidden: superuser only');
    });

    it('returns sent on success and rethrows provider errors', async () => {
        process.env.RESEND_API_KEY = 're_test';
        const send = vi.fn()
            .mockResolvedValueOnce({ data: { id: '1' }, error: null })
            .mockResolvedValueOnce({ data: null, error: { message: 'domain not verified' } });
        vi.resetModules();
        vi.doMock('resend', () => ({ Resend: class { emails = { send }; } }));
        const { sendTestEmail } = await import('../src/services/emailSender');
        expect(await sendTestEmail('a@test.dk', 'en')).toBe('sent');
        expect(send.mock.calls[0][0]).toMatchObject({ to: 'a@test.dk', subject: 'GrowWatch test email' });
        await expect(sendTestEmail('a@test.dk', 'da')).rejects.toThrow('Sending failed: domain not verified');
    });
});

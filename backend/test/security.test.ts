import { describe, expect, it } from 'vitest';
import { RateLimiter } from '../src/security/rateLimit';
import { allowedOrigins } from '../src/security/cors';
import { resolveJwtSecret } from '../src/auth';
import { clientIp } from '../src/security/clientIp';
import { exec, firstError } from './helpers';

describe('RateLimiter', () => {
    it('allows max hits per window then blocks until the window resets', () => {
        let t = 0;
        const rl = new RateLimiter(2, 1000, () => t);
        expect(rl.hit('k')).toBe(true);
        expect(rl.hit('k')).toBe(true);
        expect(rl.hit('k')).toBe(false);
        expect(rl.hit('other')).toBe(true);
        t = 1000;
        expect(rl.hit('k')).toBe(true);
    });
});

describe('login rate limit', () => {
    it('returns auth.tooManyAttempts after 10 attempts from one IP', async () => {
        const q = `mutation { login(email: "nobody@test.dk", password: "x") { token } }`;
        for (let i = 0; i < 10; i++) {
            expect(firstError(await exec(q, {}, null, '1.2.3.4'))).toBe('auth.userNotFound');
        }
        expect(firstError(await exec(q, {}, null, '1.2.3.4'))).toBe('auth.tooManyAttempts');
        expect(firstError(await exec(q, {}, null, '5.6.7.8'))).toBe('auth.userNotFound');
    });
});

describe('allowedOrigins', () => {
    it('merges CORS_ORIGINS with native/dev defaults', () => {
        const list = allowedOrigins({ CORS_ORIGINS: 'https://growwatch.dk, https://www.growwatch.dk' } as any);
        expect(list).toEqual(expect.arrayContaining([
            'https://growwatch.dk', 'https://www.growwatch.dk',
            'http://localhost:4200', 'capacitor://localhost', 'https://localhost',
        ]));
    });
});

describe('resolveJwtSecret', () => {
    it('throws in production without JWT_SECRET', () => {
        expect(() => resolveJwtSecret({ NODE_ENV: 'production' } as any)).toThrow('JWT_SECRET must be set in production');
    });
    it('uses the env value when set', () => {
        expect(resolveJwtSecret({ NODE_ENV: 'production', JWT_SECRET: 's3cret' } as any)).toBe('s3cret');
    });
    it('falls back to a dev secret outside production', () => {
        expect(resolveJwtSecret({} as any)).toBe('growwatch-dev-secret-change-in-prod');
    });
});

describe('clientIp', () => {
    const env = { PROXY_SECRET: 'abc' } as any;
    it('uses leftmost XFF when the proxy secret matches', () => {
        const req = { ip: '9.9.9.9', headers: { 'x-proxy-secret': 'abc', 'x-forwarded-for': ' 1.1.1.1 , 2.2.2.2' } };
        expect(clientIp(req, env)).toBe('1.1.1.1');
    });
    it('ignores forged XFF when the secret is missing or wrong', () => {
        expect(clientIp({ ip: '9.9.9.9', headers: { 'x-forwarded-for': '1.1.1.1' } }, env)).toBe('9.9.9.9');
        expect(clientIp({ ip: '9.9.9.9', headers: { 'x-proxy-secret': 'bad', 'x-forwarded-for': '1.1.1.1' } }, env)).toBe('9.9.9.9');
    });
    it('returns req.ip when PROXY_SECRET is not configured', () => {
        const req = { ip: '9.9.9.9', headers: { 'x-proxy-secret': 'abc', 'x-forwarded-for': '1.1.1.1' } };
        expect(clientIp(req, {} as any)).toBe('9.9.9.9');
    });
});

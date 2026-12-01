import { afterEach, describe, expect, it } from 'vitest';
import { healthStatus } from '../src/health';

describe('healthStatus', () => {
    afterEach(() => { delete process.env.RAILWAY_REPLICA_REGION; });

    it('is ok with db up when connected', () => {
        process.env.RAILWAY_REPLICA_REGION = 'europe-west4-drams3a';
        const { code, body } = healthStatus(1, new Date('2026-12-01T10:00:00Z'));
        expect(code).toBe(200);
        expect(body).toEqual({ status: 'ok', db: 'up', region: 'europe-west4-drams3a', timestamp: '2026-12-01T10:00:00.000Z' });
    });

    it.each([0, 2, 3])('is 503 with db down when readyState is %i', state => {
        const { code, body } = healthStatus(state, new Date('2026-12-01T10:00:00Z'));
        expect(code).toBe(503);
        expect(body).toMatchObject({ status: 'error', db: 'down', region: null });
    });
});

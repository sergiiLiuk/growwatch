export interface Health {
    status: 'ok' | 'error';
    db: 'up' | 'down';
    region: string | null;
    timestamp: string;
}

/** Health for uptime checks: 200 only when MongoDB is connected (mongoose readyState 1). */
export function healthStatus(readyState: number, now = new Date()): { code: number; body: Health } {
    const up = readyState === 1;
    return {
        code: up ? 200 : 503,
        body: {
            status: up ? 'ok' : 'error',
            db: up ? 'up' : 'down',
            region: process.env.RAILWAY_REPLICA_REGION ?? null,
            timestamp: now.toISOString(),
        },
    };
}

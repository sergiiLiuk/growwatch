interface Bucket { count: number; resetAt: number }

/** Fixed-window in-memory limiter. Single-instance only (Railway runs one). */
export class RateLimiter {
    private buckets = new Map<string, Bucket>();

    constructor(private max: number, private windowMs: number, private now: () => number = Date.now) {}

    /** Records a hit; returns false when the key is over its limit for the current window. */
    hit(key: string): boolean {
        const t = this.now();
        const bucket = this.buckets.get(key);
        if (!bucket || bucket.resetAt <= t) {
            this.buckets.set(key, { count: 1, resetAt: t + this.windowMs });
            this.sweep(t);
            return true;
        }
        bucket.count++;
        return bucket.count <= this.max;
    }

    reset(): void {
        this.buckets.clear();
    }

    private sweep(t: number): void {
        if (this.buckets.size < 10_000) return;
        for (const [key, b] of this.buckets) if (b.resetAt <= t) this.buckets.delete(key);
    }
}

export const authLimiter = new RateLimiter(10, 15 * 60 * 1000);

export function enforceAuthLimit(scope: string, ip: string | undefined): void {
    if (!authLimiter.hit(`${scope}:${ip ?? 'unknown'}`)) throw new Error('auth.tooManyAttempts');
}

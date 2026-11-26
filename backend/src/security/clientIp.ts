/**
 * Resolves the caller's IP for rate limiting. Requests that came through our Vercel
 * proxy carry a shared secret; only then do we trust the forwarded client address.
 * Otherwise X-Forwarded-For could be forged, so we use the connecting address.
 */
export function clientIp(
    req: { ip?: string; headers: Record<string, string | string[] | undefined> },
    env: NodeJS.ProcessEnv = process.env,
): string {
    const secret = env.PROXY_SECRET;
    if (secret && req.headers['x-proxy-secret'] === secret) {
        const xff = req.headers['x-forwarded-for'];
        const first = (Array.isArray(xff) ? xff[0] : xff)?.split(',')[0].trim();
        if (first) return first;
    }
    return req.ip ?? 'unknown';
}

import { JwtPayload, verifyToken } from '../auth';
import { User, UserRole } from '../models';

/**
 * A signed token alone is not enough: the account must still exist. The role also
 * comes from the database, so a demoted superuser loses Admin at once. Answers are
 * cached for a minute per user, so a signed-in request costs one lookup a minute.
 */
const CACHE_MS = 60_000;
const cache = new Map<string, { role: UserRole | null; at: number }>();

async function accountRole(userId: string): Promise<UserRole | null> {
    const hit = cache.get(userId);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.role;
    let role: UserRole | null = null;
    try {
        const u = await User.findById(userId).select('role').lean();
        role = (u?.role as UserRole | undefined) ?? null;
    } catch {
        role = null; // not a valid id: treat as gone
    }
    cache.set(userId, { role, at: Date.now() });
    return role;
}

/** The signed-in user for a request, or null when the token is missing, invalid or the account no longer exists. */
export async function userFromAuthHeader(authHeader: string | undefined): Promise<JwtPayload | null> {
    if (!authHeader?.startsWith('Bearer ')) return null;
    let payload: JwtPayload;
    try {
        payload = verifyToken(authHeader.slice(7));
    } catch {
        return null;
    }
    const role = await accountRole(payload.userId);
    return role ? { ...payload, role } : null;
}

/** Forget a cached answer (after deleting an account or changing its role), so it takes effect at once. */
export function forgetAccount(userId: string): void {
    cache.delete(userId);
}

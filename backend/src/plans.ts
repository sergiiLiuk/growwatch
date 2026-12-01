import { User } from './models';
import type { Ctx } from './graphql/context';
import { requireUser } from './graphql/context';

export type Feature = 'ai' | 'seasonComparison' | 'photos' | 'seasonReport';
export const ALL_FEATURES: Feature[] = ['ai', 'seasonComparison', 'photos', 'seasonReport'];

const PLAN_FEATURES: Record<string, Feature[]> = { free: [], plus: [], pro: ALL_FEATURES };

/** What a user's plan includes. Superusers get everything; the tier decides for everyone else. */
export function featuresFor(u: { role: string; subscriptionTier?: string | null }): Feature[] {
    if (u.role === 'superuser') return ALL_FEATURES;
    return PLAN_FEATURES[u.subscriptionTier ?? 'free'] ?? [];
}

export function hasFeature(u: { role: string; subscriptionTier?: string | null }, f: Feature): boolean {
    return featuresFor(u).includes(f);
}

/** Resolver guard: the signed-in user's plan must include `f` (tier is read from the DB, not the token). */
export async function requireFeature(ctx: Ctx, f: Feature) {
    const user = requireUser(ctx);
    const doc = await User.findById(user.userId).select('role subscriptionTier').lean();
    if (!doc || !hasFeature(doc as any, f)) throw new Error('auth.featureNotIncluded');
    return user;
}

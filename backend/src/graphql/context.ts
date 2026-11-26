import type { JwtPayload } from '../auth';

export interface Ctx {
    user: JwtPayload | null;
    ip?: string;
}

export function requireUser(ctx: Ctx): JwtPayload {
    if (!ctx.user) throw new Error('Unauthorized');
    return ctx.user;
}

export function requireSuperuser(ctx: Ctx): JwtPayload {
    const user = requireUser(ctx);
    if (user.role !== 'superuser') throw new Error('Forbidden: superuser only');
    return user;
}

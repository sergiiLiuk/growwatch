import { Plant, User, UserSettings } from '../../models';
import { hashPassword } from '../../auth';
import { Ctx, requireSuperuser } from '../../graphql/context';
import { cascadeDeleteUser } from '../account/resolvers';
import { computeFunnel, topOtherCrops } from './funnel';
import { sendTestEmail } from '../../services/emailSender';

export const resolvers = {
    Query: {
        allUsers: async (_: any, __: any, ctx: Ctx) => {
            requireSuperuser(ctx);

            const users = await User.find({}).sort({ createdAt: 1 }).lean();
            const plantCounts = await Plant.aggregate([{ $group: { _id: '$userId', n: { $sum: 1 } } }]);
            const plantsByUser = new Map(plantCounts.map((p: any) => [p._id, p.n]));

            return users.map((u: any) => ({
                id: u._id.toString(),
                email: u.email,
                role: u.role,
                subscriptionTier: u.subscriptionTier ?? 'free',
                createdAt: u.createdAt instanceof Date ? u.createdAt.toISOString() : String(u.createdAt ?? ''),
                plantCount: plantsByUser.get(u._id.toString()) ?? 0,
                lastActiveAt: u.lastActiveAt instanceof Date ? u.lastActiveAt.toISOString() : null,
            }));
        },
        adminFunnel: async (_: any, __: any, ctx: Ctx) => {
            requireSuperuser(ctx);
            const raw = process.env.FUNNEL_START;
            const parsed = raw ? new Date(raw) : undefined;
            const start = parsed && !isNaN(parsed.getTime()) ? parsed : undefined;
            const [funnel, otherCrops] = await Promise.all([computeFunnel(new Date(), start), topOtherCrops()]);
            return { ...funnel, topOtherCrops: otherCrops };
        },
    },

    Mutation: {
        sendTestEmail: async (_: any, __: any, ctx: Ctx) => {
            const authUser = requireSuperuser(ctx);
            const user = await User.findById(authUser.userId).select('email').lean();
            if (!user) throw new Error('Unauthorized');
            const settings = await UserSettings.findOne({ userId: authUser.userId }).select('locale').lean();
            return sendTestEmail(user.email, settings?.locale === 'en' ? 'en' : 'da');
        },
        setSubscriptionTier: async (_: any, { userId, tier }: { userId: string; tier: string }, ctx: Ctx) => {
            requireSuperuser(ctx);
            if (!['free', 'plus', 'pro'].includes(tier)) throw new Error('Invalid tier');
            const target = await User.findById(userId).lean();
            if (!target) throw new Error('User not found');
            if (target.role === 'superuser' && tier !== 'pro') {
                throw new Error('Superusers are always Pro');
            }
            if (target.role === 'demo' && tier !== 'free') {
                throw new Error('Demo accounts are always on Free tier');
            }
            const user = await User.findByIdAndUpdate(
                userId,
                { subscriptionTier: tier },
                { new: true },
            ).lean();
            if (!user) throw new Error('User not found');
            const u: any = user;
            return {
                id: u._id.toString(),
                email: u.email,
                role: u.role,
                subscriptionTier: u.subscriptionTier ?? 'free',
                createdAt: u.createdAt instanceof Date ? u.createdAt.toISOString() : String(u.createdAt ?? ''),
                plantCount: 0,
            };
        },
        adminCreateUser: async (_: any, { email, password, role, tier }: { email: string; password: string; role: string; tier: string }, ctx: Ctx) => {
            requireSuperuser(ctx);
            const trimmedEmail = email.trim().toLowerCase();
            if (!trimmedEmail) throw new Error('Email required');
            if (!password || password.length < 8) throw new Error('Password must be at least 8 characters');
            if (!['user', 'superuser', 'demo'].includes(role)) throw new Error('Invalid role');
            if (!['free', 'plus', 'pro'].includes(tier)) throw new Error('Invalid tier');
            const existing = await User.findOne({ email: trimmedEmail });
            if (existing) throw new Error('A user with that email already exists');
            // Role overrides tier: superuser is always pro, demo is always free.
            const finalTier = role === 'superuser' ? 'pro' : role === 'demo' ? 'free' : tier;
            const passwordHash = await hashPassword(password);
            const doc: any = await User.create({
                email: trimmedEmail,
                passwordHash,
                role: role as 'user' | 'superuser' | 'demo',
                subscriptionTier: finalTier as 'free' | 'plus' | 'pro',
            });
            return {
                id: doc._id.toString(),
                email: doc.email,
                role: doc.role,
                subscriptionTier: doc.subscriptionTier ?? 'free',
                createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : new Date().toISOString(),
                plantCount: 0,
            };
        },
        adminUpdateUser: async (_: any, { userId, email, role, tier }: { userId: string; email?: string; role?: string; tier?: string }, ctx: Ctx) => {
            const authUser = requireSuperuser(ctx);
            const update: any = {};
            if (email !== undefined) {
                const e = email.trim().toLowerCase();
                if (!e) throw new Error('Email required');
                const dup = await User.findOne({ email: e, _id: { $ne: userId } });
                if (dup) throw new Error('A user with that email already exists');
                update.email = e;
            }
            if (role !== undefined) {
                if (!['user', 'superuser', 'demo'].includes(role)) throw new Error('Invalid role');
                // Don't allow demoting yourself from superuser (lockout protection)
                if (userId === authUser.userId && role !== 'superuser') {
                    throw new Error('Cannot demote your own superuser account');
                }
                // Don't allow demoting the last superuser
                if (role !== 'superuser') {
                    const target = await User.findById(userId).lean();
                    if (target?.role === 'superuser') {
                        const superCount = await User.countDocuments({ role: 'superuser' });
                        if (superCount <= 1) throw new Error('Cannot demote the last superuser');
                    }
                }
                update.role = role;
            }
            if (tier !== undefined) {
                if (!['free', 'plus', 'pro'].includes(tier)) throw new Error('Invalid tier');
                update.subscriptionTier = tier;
            }
            // Role overrides tier: superuser → pro, demo → free.
            if (update.role === 'superuser') update.subscriptionTier = 'pro';
            else if (update.role === 'demo') update.subscriptionTier = 'free';
            const user = await User.findByIdAndUpdate(userId, update, { new: true }).lean();
            if (!user) throw new Error('User not found');
            const u: any = user;
            return {
                id: u._id.toString(),
                email: u.email,
                role: u.role,
                subscriptionTier: u.subscriptionTier ?? 'free',
                createdAt: u.createdAt instanceof Date ? u.createdAt.toISOString() : String(u.createdAt ?? ''),
                plantCount: 0,
            };
        },
        adminDeleteUser: async (_: any, { userId }: { userId: string }, ctx: Ctx) => {
            const user = requireSuperuser(ctx);
            if (userId === user.userId) throw new Error('Cannot delete your own account');
            const target = await User.findById(userId).lean();
            if (!target) throw new Error('User not found');
            if (target.role === 'superuser') {
                const superCount = await User.countDocuments({ role: 'superuser' });
                if (superCount <= 1) throw new Error('Cannot delete the last superuser');
            }
            // Full cascade — plants, actions, reminders, tokens,
            // everything. Same helper as the self-serve deletion.
            await cascadeDeleteUser(userId);
            return true;
        },
    },
};

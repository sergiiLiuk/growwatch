import { Plant, PushSubscription, SchedulerStat, User, UserSettings } from '../../models';
import { isPushConfigured } from '../../services/pushSender';
import { reminderSchedulerStatus } from '../../services/reminderScheduler';
import { Ctx, requireSuperuser } from '../../graphql/context';
import { cascadeDeleteUser } from '../account/resolvers';
import { forgetAccount } from '../../graphql/authContext';
import { isDeliverableEmail } from '../../services/emailAddress';
import { computeFunnel, topOtherCrops } from './funnel';
import { dailyActivity } from './activity';

export const resolvers = {
    Query: {
        allUsers: async (_: any, __: any, ctx: Ctx) => {
            requireSuperuser(ctx);

            const users = await User.find({}).sort({ createdAt: 1 }).lean();
            const plantCounts = await Plant.aggregate([{ $group: { _id: '$userId', n: { $sum: 1 } } }]);
            const plantsByUser = new Map(plantCounts.map((p: any) => [p._id, p.n]));
            const settings = await UserSettings.find({ locale: { $type: 'string' } }).select('userId locale').lean();
            const localeByUser = new Map(settings.map((s: any) => [s.userId as string, s.locale as string]));

            return users.map((u: any) => ({
                id: u._id.toString(),
                email: u.email,
                role: u.role,
                subscriptionTier: u.subscriptionTier ?? 'free',
                createdAt: u.createdAt instanceof Date ? u.createdAt.toISOString() : String(u.createdAt ?? ''),
                plantCount: plantsByUser.get(u._id.toString()) ?? 0,
                lastActiveAt: u.lastActiveAt instanceof Date ? u.lastActiveAt.toISOString() : null,
                emailVerified: !!u.emailVerified,
                locale: localeByUser.get(u._id.toString()) ?? null,
            }));
        },
        adminDailyActivity: async (_: any, { days }: { days: number }, ctx: Ctx) => {
            requireSuperuser(ctx);
            return dailyActivity(new Date(), days);
        },
        adminFunnel: async (_: any, __: any, ctx: Ctx) => {
            requireSuperuser(ctx);
            const raw = process.env.FUNNEL_START;
            const parsed = raw ? new Date(raw) : undefined;
            const start = parsed && !isNaN(parsed.getTime()) ? parsed : undefined;
            const [funnel, otherCrops] = await Promise.all([computeFunnel(new Date(), start), topOtherCrops()]);
            return { ...funnel, topOtherCrops: otherCrops };
        },
        adminReminderHealth: async (_: any, __: any, ctx: Ctx) => {
            requireSuperuser(ctx);
            const since = new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10);
            const [rows, devices, users] = await Promise.all([
                SchedulerStat.find({ day: { $gte: since } }).sort({ day: -1 }).lean(),
                PushSubscription.countDocuments({}),
                PushSubscription.distinct('userId'),
            ]);
            const status = reminderSchedulerStatus();
            return {
                lastPassAt: status.lastPassAt ? status.lastPassAt.toISOString() : null,
                retrying: status.retrying,
                pushConfigured: isPushConfigured(),
                heartbeatConfigured: !!process.env.REMINDER_HEARTBEAT_URL,
                devices,
                usersWithPush: users.length,
                days: rows.map((r: any) => ({ day: r.day, notified: r.notified ?? 0, sent: r.sent ?? 0, undelivered: r.undelivered ?? 0, failed: r.failed ?? 0 })),
            };
        },
    },

    Mutation: {
        setSubscriptionTier: async (_: any, { userId, tier }: { userId: string; tier: string }, ctx: Ctx) => {
            requireSuperuser(ctx);
            if (!['free', 'plus', 'pro'].includes(tier)) throw new Error('Invalid tier');
            const target = await User.findById(userId).lean();
            if (!target) throw new Error('User not found');
            if (target.role === 'superuser' && tier !== 'pro') {
                throw new Error('Superusers are always Pro');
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
                emailVerified: !!u.emailVerified,
                locale: null,
            };
        },
        adminUpdateUser: async (_: any, { userId, email, role, tier }: { userId: string; email?: string | null; role?: string | null; tier?: string | null }, ctx: Ctx) => {
            const authUser = requireSuperuser(ctx);
            const update: any = {};
            // A missing or null field means "leave it as it is" (the Admin page sends null for unchanged fields).
            if (email != null) {
                const e = email.trim().toLowerCase();
                if (!e) throw new Error('Email required');
                // An unchanged address (e.g. the 'super' login) stays allowed.
                const current = await User.findById(userId).select('email').lean();
                if (e !== current?.email && !isDeliverableEmail(e)) throw new Error('auth.invalidEmail');
                const dup = await User.findOne({ email: e, _id: { $ne: userId } });
                if (dup) throw new Error('A user with that email already exists');
                update.email = e;
            }
            if (role != null) {
                if (!['user', 'superuser'].includes(role)) throw new Error('Invalid role');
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
                forgetAccount(userId);
            }
            if (tier != null) {
                if (!['free', 'plus', 'pro'].includes(tier)) throw new Error('Invalid tier');
                update.subscriptionTier = tier;
            }
            // Role overrides tier: superuser → pro.
            if (update.role === 'superuser') update.subscriptionTier = 'pro';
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
                emailVerified: !!u.emailVerified,
                locale: null,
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

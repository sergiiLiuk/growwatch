import { UsageDaily } from '../../models';
import { Ctx, requireSuperuser, requireUser } from '../../graphql/context';
import { MAX_BATCH, isUsageEvent } from './events';

const DAY_MS = 86_400_000;

export const resolvers = {
    Query: {
        adminUsage: async (_: any, { days }: { days: number }, ctx: Ctx) => {
            requireSuperuser(ctx);
            const span = Math.min(90, Math.max(1, Math.floor(days)));
            const from = new Date(Date.now() - (span - 1) * DAY_MS).toISOString().slice(0, 10);
            const rows = await UsageDaily.aggregate([
                { $match: { day: { $gte: from } } },
                { $project: { name: 1, count: 1, users: 1 } },
                { $unwind: { path: '$users', preserveNullAndEmptyArrays: true } },
                { $group: { _id: { name: '$name', user: '$users' } } },
                { $group: { _id: '$_id.name', users: { $sum: { $cond: [{ $ifNull: ['$_id.user', false] }, 1, 0] } } } },
            ]);
            const counts = await UsageDaily.aggregate([
                { $match: { day: { $gte: from } } },
                { $group: { _id: '$name', count: { $sum: '$count' } } },
            ]);
            const active = await UsageDaily.distinct('users', { day: { $gte: from } });
            const usersBy = new Map(rows.map((r: any) => [r._id, r.users]));
            const items = counts
                .map((c: any) => ({ name: c._id as string, count: c.count as number, users: usersBy.get(c._id) ?? 0 }))
                .sort((a, b) => b.users - a.users || b.count - a.count);
            return { activeUsers: active.length, items };
        },
    },
    Mutation: {
        trackUsage: async (_: any, { events }: { events: string[] }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const valid = events.slice(0, MAX_BATCH).filter(isUsageEvent);
            if (valid.length === 0) return true;
            const now = new Date();
            const day = now.toISOString().slice(0, 10);
            const date = new Date(`${day}T00:00:00.000Z`);
            const perName = new Map<string, number>();
            for (const name of valid) perName.set(name, (perName.get(name) ?? 0) + 1);
            await UsageDaily.bulkWrite([...perName].map(([name, n]) => ({
                updateOne: {
                    filter: { day, name },
                    update: { $inc: { count: n }, $addToSet: { users: user.userId }, $setOnInsert: { date } },
                    upsert: true,
                },
            })));
            return true;
        },
    },
};

import { Plant, PlantReminder, PushSubscription, ReminderActionType } from '../../models';
import { Ctx, requireUser } from '../../graphql/context';
import { DEFAULT_NOTIFY_TIME, NOTIFY_TIME_PATTERN } from './schedule';
import { nextDueFromLastAction } from './recompute';
import { userTimeZone } from './userTimeZone';

function mapReminder(doc: any) {
    // Legacy testing rows may have fractional intervalDays (sub-day intervals
    // were briefly supported). Coerce to a whole number ≥ 1 so the GraphQL
    // Int! return type doesn't reject the response.
    const intervalDays = Math.max(1, Math.round(Number(doc.intervalDays) || 1));
    return {
        id: doc._id.toString(),
        plantId: doc.plantId,
        actionType: doc.actionType,
        intervalDays,
        notifyTime: doc.notifyTime ?? null,
        nextDueAt: doc.nextDueAt instanceof Date ? doc.nextDueAt.toISOString() : String(doc.nextDueAt),
        snoozedUntil: doc.snoozedUntil instanceof Date ? doc.snoozedUntil.toISOString() : (doc.snoozedUntil ?? null),
        enabled: doc.enabled,
    };
}

export const resolvers = {
    Query: {
        plantReminders: async (_: any, { plantId }: { plantId?: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const query: any = { userId: user.userId };
            if (plantId) query.plantId = plantId;
            const docs = await PlantReminder.find(query).sort({ nextDueAt: 1 }).lean();
            return docs.map(mapReminder);
        },
        vapidPublicKey: () => process.env.VAPID_PUBLIC_KEY ?? null,
    },

    Mutation: {
        setPlantReminder: async (_: any, { plantId, actionType, intervalDays, enabled, notifyTime }: { plantId: string; actionType: ReminderActionType; intervalDays: number; enabled: boolean; notifyTime?: string | null }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const plant = await Plant.findOne({ _id: plantId, userId: user.userId });
            if (!plant) throw new Error('Plant not found');
            if (!Number.isInteger(intervalDays) || intervalDays < 1 || intervalDays > 365) {
                throw new Error('Interval must be a whole number between 1 and 365 days');
            }
            if (notifyTime && !NOTIFY_TIME_PATTERN.test(notifyTime)) {
                throw new Error('notifyTime must be in HH:mm 24-hour format');
            }
            // Every reminder has a time of day; 08:00 when the client sends none.
            const time = notifyTime || DEFAULT_NOTIFY_TIME;
            const timeZone = await userTimeZone(user.userId);

            const existing = await PlantReminder.findOne({ plantId, userId: user.userId, actionType });
            let nextDueAt: Date;
            if (!existing || (enabled && !existing.enabled) || existing.intervalDays !== intervalDays || (existing.notifyTime ?? null) !== time) {
                // New, switched back on, or a new interval/time: count from the last time this was done (or now).
                nextDueAt = await nextDueFromLastAction({ plantId, userId: user.userId, actionType, intervalDays, notifyTime: time }, timeZone);
            } else {
                nextDueAt = existing.nextDueAt;
            }

            const doc = await PlantReminder.findOneAndUpdate(
                { plantId, userId: user.userId, actionType },
                {
                    $set: { intervalDays, enabled, nextDueAt, notifyTime: time },
                    $setOnInsert: { plantId, userId: user.userId, actionType },
                },
                { upsert: true, new: true },
            ).lean();
            return mapReminder(doc);
        },
        disableAllReminders: async (_: any, __: unknown, ctx: Ctx) => {
            const user = requireUser(ctx);
            const result = await PlantReminder.updateMany(
                { userId: user.userId, enabled: true },
                { $set: { enabled: false } },
            );
            return result.modifiedCount ?? 0;
        },
        removePlantReminder: async (_: any, { id }: { id: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const result = await PlantReminder.findOneAndDelete({ _id: id, userId: user.userId });
            return result !== null;
        },
        snoozeReminder: async (_: any, { id, hours }: { id: string; hours?: number }, ctx: Ctx) => {
            const user = requireUser(ctx);
            // A snooze is relative ("24 h from now"), so it needs no time zone.
            const h = hours && hours > 0 ? Math.min(hours, 168) : 24;
            const doc = await PlantReminder.findOneAndUpdate(
                { _id: id, userId: user.userId },
                { $set: { snoozedUntil: new Date(Date.now() + h * 60 * 60 * 1000), lastNotifiedAt: null } },
                { new: true },
            ).lean();
            if (!doc) throw new Error('Reminder not found');
            return mapReminder(doc);
        },
        subscribeToPush: async (_: any, { subscription }: { subscription: { endpoint: string; p256dh: string; auth: string } }, ctx: Ctx) => {
            const user = requireUser(ctx);
            await PushSubscription.findOneAndUpdate(
                { userId: user.userId, endpoint: subscription.endpoint },
                { $set: { p256dh: subscription.p256dh, auth: subscription.auth }, $setOnInsert: { userId: user.userId, endpoint: subscription.endpoint } },
                { upsert: true },
            );
            return true;
        },
        unsubscribeFromPush: async (_: any, { endpoint }: { endpoint: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            await PushSubscription.deleteOne({ userId: user.userId, endpoint });
            return true;
        },
    },
};

import { Plant, PlantReminder, PushSubscription, ReminderActionType } from '../../models';
import { Ctx, requireUser } from '../../graphql/context';
import { computeNextDueAt, DEFAULT_NOTIFY_TIME, NOTIFY_TIME_PATTERN, startOnToUtc } from './schedule';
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
        once: doc.once === true,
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
        setPlantReminder: async (
            _: any,
            { plantId, actionType, intervalDays, enabled, notifyTime, once, startOn }: {
                plantId: string; actionType: ReminderActionType; intervalDays: number; enabled: boolean;
                notifyTime?: string | null; once?: boolean | null; startOn?: string | null;
            },
            ctx: Ctx,
        ) => {
            const user = requireUser(ctx);
            const plant = await Plant.findOne({ _id: plantId, userId: user.userId });
            if (!plant) throw new Error('plant.notFound');
            if (!Number.isInteger(intervalDays) || intervalDays < 1 || intervalDays > 365) {
                throw new Error('reminder.invalidInterval');
            }
            if (notifyTime && !NOTIFY_TIME_PATTERN.test(notifyTime)) {
                throw new Error('reminder.invalidTime');
            }
            // Every reminder has a time of day; 08:00 when the client sends none.
            const time = notifyTime || DEFAULT_NOTIFY_TIME;
            const timeZone = await userTimeZone(user.userId);

            // A chosen start day wins; validated before anything is written.
            const startAt = startOn ? startOnToUtc(startOn, time, timeZone) : null;

            const existing = await PlantReminder.findOne({ plantId, userId: user.userId, actionType });
            const isOnce = once ?? existing?.once ?? false;
            const $set: Record<string, unknown> = { intervalDays, enabled, notifyTime: time, once: isOnce };
            const $unset: Record<string, ''> = {};
            if (startAt) {
                $set.nextDueAt = startAt;
                $unset.snoozedUntil = '';
                $unset.lastNotifiedAt = '';
            } else if (!existing || (enabled && !existing.enabled) || existing.intervalDays !== intervalDays
                || (existing.notifyTime ?? null) !== time || (existing.once ?? false) !== isOnce) {
                // New, switched back on, or a new repeat/time: count from the last time this was done (or now).
                // A one-time reminder without a start day is simply the next time of day.
                $set.nextDueAt = isOnce
                    ? computeNextDueAt(1, new Date(), time, timeZone, 'now')
                    : await nextDueFromLastAction({ plantId, userId: user.userId, actionType, intervalDays, notifyTime: time }, timeZone);
            }
            // Turning a reminder on (or re-scheduling it) starts fresh: no longer "done".
            if (enabled) $unset.doneByActionId = '';

            const doc = await PlantReminder.findOneAndUpdate(
                { plantId, userId: user.userId, actionType },
                {
                    $set,
                    ...(Object.keys($unset).length ? { $unset } : {}),
                    $setOnInsert: { plantId, userId: user.userId, actionType },
                },
                { upsert: true, new: true },
            ).lean();
            return mapReminder(doc);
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
            if (!doc) throw new Error('reminder.notFound');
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

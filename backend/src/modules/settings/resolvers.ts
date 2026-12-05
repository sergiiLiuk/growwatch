import { UserSettings } from '../../models';
import { Ctx, requireUser } from '../../graphql/context';
import { retimeReminders } from '../reminders/retime';
import { resolveTimeZone } from '../reminders/schedule';

function mapSettings(settings: any) {
    return {
        name: settings?.name ?? null,
        frostThreshold: settings?.frostThreshold ?? null,
        heatThreshold: settings?.heatThreshold ?? null,
        windThreshold: settings?.windThreshold ?? null,
        alertsEnabled: settings?.alertsEnabled ?? null,
        locale: settings?.locale ?? null,
        smartTipsEnabled: settings?.smartTipsEnabled ?? null,
        morningTipTime: settings?.morningTipTime ?? null,
        eveningTipTime: settings?.eveningTipTime ?? null,
        timezone: settings?.timezone ?? null,
        location: settings?.location
            ? { lat: settings.location.lat, lng: settings.location.lng, city: settings.location.city ?? null }
            : null,
        reminderNudgeSnoozedUntil: settings?.reminderNudgeSnoozedUntil
            ? new Date(settings.reminderNudgeSnoozedUntil).toISOString()
            : null,
        caughtUpHiddenUntil: settings?.caughtUpHiddenUntil
            ? new Date(settings.caughtUpHiddenUntil).toISOString()
            : null,
        bedsNudgeDismissedAt: settings?.bedsNudgeDismissedAt
            ? new Date(settings.bedsNudgeDismissedAt).toISOString()
            : null,
        feedbackStripHiddenUntil: settings?.feedbackStripHiddenUntil
            ? new Date(settings.feedbackStripHiddenUntil).toISOString()
            : null,
        feedbackAskedAt: settings?.feedbackAskedAt ? new Date(settings.feedbackAskedAt).toISOString() : null,
    };
}

/** How long "Not now" hides the Home set-a-reminder card. */
const REMINDER_NUDGE_SNOOZE_MS = 14 * 86_400_000;
/** The furthest ahead the caught-up card can be hidden. */
const CAUGHT_UP_HIDE_MAX_MS = 366 * 86_400_000;

export const resolvers = {
    Query: {
        myUserSettings: async (_: any, __: any, ctx: Ctx) => {
            const user = requireUser(ctx);
            const settings = await UserSettings.findOne({ userId: user.userId }).lean();
            return mapSettings(settings);
        },
    },

    Mutation: {
        updateUserSettings: async (
            _: any,
            args: {
                name?: string | null;
                frostThreshold?: number | null;
                heatThreshold?: number | null;
                windThreshold?: number | null;
                alertsEnabled?: boolean | null;
                locale?: string | null;
                smartTipsEnabled?: boolean | null;
                morningTipTime?: string | null;
                eveningTipTime?: string | null;
                timezone?: string | null;
                location?: { lat: number; lng: number; city?: string | null } | null;
            },
            ctx: Ctx
        ) => {
            const user = requireUser(ctx);

            const $set: any = {};
            const $unset: any = {};

            // null explicitly resets a field to default; undefined leaves it unchanged
            const apply = <T>(key: string, value: T | null | undefined, validate: (v: any) => boolean) => {
                if (value === null) $unset[key] = '';
                else if (value !== undefined && validate(value)) $set[key] = value;
            };

            apply('name', args.name?.trim().slice(0, 40) ?? args.name, (v) => typeof v === 'string' && v.length > 0);
            apply('frostThreshold', args.frostThreshold, (v) => typeof v === 'number');
            apply('heatThreshold', args.heatThreshold, (v) => typeof v === 'number');
            apply('windThreshold', args.windThreshold, (v) => typeof v === 'number');
            apply('alertsEnabled', args.alertsEnabled, (v) => typeof v === 'boolean');
            apply('locale', args.locale, (v) => typeof v === 'string');
            apply('smartTipsEnabled', args.smartTipsEnabled, (v) => typeof v === 'boolean');
            apply('morningTipTime', args.morningTipTime, (v) => typeof v === 'string' && /^\d{2}:\d{2}$/.test(v));
            apply('eveningTipTime', args.eveningTipTime, (v) => typeof v === 'string' && /^\d{2}:\d{2}$/.test(v));
            apply('timezone', args.timezone, (v) => {
                if (typeof v !== 'string' || !v) return false;
                // Reject anything Intl can't resolve so a bad value can't break the scheduler.
                try { new Intl.DateTimeFormat('en-GB', { timeZone: v }); return true; } catch { return false; }
            });
            apply('location', args.location, (v) => v && typeof v.lat === 'number' && typeof v.lng === 'number');

            const update: any = { $setOnInsert: { userId: user.userId } };
            if (Object.keys($set).length) update.$set = $set;
            if (Object.keys($unset).length) update.$unset = $unset;

            // new: false returns the document as it was, so the previous zone is read atomically with the write.
            const before = await UserSettings.findOneAndUpdate(
                { userId: user.userId },
                update,
                { upsert: true, new: false }
            ).lean();
            const settings = await UserSettings.findOne({ userId: user.userId }).lean();
            if ($set.timezone !== undefined || $unset.timezone !== undefined) {
                const previousZone = resolveTimeZone(before?.timezone);
                const nextZone = resolveTimeZone(settings?.timezone);
                if (previousZone !== nextZone) {
                    // Never fail a settings save because of reminders.
                    try { await retimeReminders(user.userId, previousZone, nextZone); }
                    catch (err) { console.error('Re-timing reminders after a zone change failed:', err); }
                }
            }
            return mapSettings(settings);
        },

        snoozeReminderNudge: async (_: any, __: any, ctx: Ctx) => {
            const user = requireUser(ctx);
            const settings = await UserSettings.findOneAndUpdate(
                { userId: user.userId },
                {
                    $set: { reminderNudgeSnoozedUntil: new Date(Date.now() + REMINDER_NUDGE_SNOOZE_MS) },
                    $setOnInsert: { userId: user.userId },
                },
                { upsert: true, new: true },
            ).lean();
            return mapSettings(settings);
        },

        dismissBedsNudge: async (_: any, __: any, ctx: Ctx) => {
            const user = requireUser(ctx);
            const settings = await UserSettings.findOneAndUpdate(
                { userId: user.userId },
                { $set: { bedsNudgeDismissedAt: new Date() }, $setOnInsert: { userId: user.userId } },
                { upsert: true, new: true },
            ).lean();
            return mapSettings(settings);
        },

        hideCaughtUp: async (_: any, { until }: { until: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            const at = new Date(until);
            if (Number.isNaN(at.getTime())) throw new Error('Invalid date');
            const capped = new Date(Math.min(at.getTime(), Date.now() + CAUGHT_UP_HIDE_MAX_MS));
            const settings = await UserSettings.findOneAndUpdate(
                { userId: user.userId },
                { $set: { caughtUpHiddenUntil: capped }, $setOnInsert: { userId: user.userId } },
                { upsert: true, new: true },
            ).lean();
            return mapSettings(settings);
        },
    },
};

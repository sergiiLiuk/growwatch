import { reportError } from '../monitoring';
import { PlantReminder, Plant, SchedulerStat, UserSettings } from '../models';
import { sendPushToUser } from './pushSender';
import { pushCopy, pushLocale } from './pushCopy';
import { weatherPushTick } from './weatherPush';

const NOTIFY_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const REQUEST_TICK_MIN_INTERVAL_MS = 10 * 60 * 1000; // request-driven ticks debounced to 10 min
const SCHEDULER_INTERVAL_MS = 60 * 1000; // the server's own timer: reminders go out within a minute of being due
const WEATHER_MIN_INTERVAL_MS = 10 * 60 * 1000; // the weather check runs at most this often, however often the timer ticks
const GIVE_UP_AFTER_MS = 6 * 60 * 60 * 1000; // matches the push TTL: a reminder this late is not worth retrying
const HEARTBEAT_MIN_INTERVAL_MS = 5 * 60 * 1000; // Healthchecks.io ping at most this often

let lastWeatherAt = 0;
let lastIdleLogAt = 0;

/** Weather pushes are an evening job per user; a once-a-minute timer must not refetch forecasts every minute. */
async function throttledWeatherTick(): Promise<void> {
    if (Date.now() - lastWeatherAt < WEATHER_MIN_INTERVAL_MS) return;
    lastWeatherAt = Date.now();
    await weatherPushTick();
}

let lastTickAt = 0;
let tickInFlight = false;
let lastPassAt = 0;        // last reminder pass that finished without an error
let lastHeartbeatAt = 0;
let retrying = 0;          // reminders whose sends all failed in the last pass, to be retried

/** For Admin: when the reminder check last finished, and how many reminders are waiting to be retried. */
export function reminderSchedulerStatus(): { lastPassAt: Date | null; retrying: number } {
    return { lastPassAt: lastPassAt ? new Date(lastPassAt) : null, retrying };
}

/** Test hook: forget timers and throttles between tests. */
export function _resetSchedulerForTests(): void {
    lastTickAt = 0; lastPassAt = 0; lastHeartbeatAt = 0; lastWeatherAt = 0; lastIdleLogAt = 0; retrying = 0;
}

/**
 * Tells Healthchecks.io (REMINDER_HEARTBEAT_URL) that the reminder check ran, so it emails
 * the owner when the pings stop. Success pings at most every 5 minutes; a failure pings
 * <url>/fail at once. Never throws and never delays reminders for long.
 */
export async function heartbeat(ok: boolean, now = Date.now()): Promise<void> {
    const url = process.env.REMINDER_HEARTBEAT_URL;
    if (!url) return;
    if (ok && now - lastHeartbeatAt < HEARTBEAT_MIN_INTERVAL_MS) return;
    if (ok) lastHeartbeatAt = now;
    try {
        await fetch(ok ? url : `${url.replace(/\/$/, '')}/fail`, { signal: AbortSignal.timeout(5000) });
    } catch (err) {
        console.warn('reminder heartbeat failed:', (err as Error)?.message);
    }
}

/**
 * Looks for due reminders that haven't been notified in the last 24h, sends
 * push notifications, and stamps lastNotifiedAt. The Home page surfaces
 * due reminders live regardless — this scheduler exists only to drive push.
 * Exported for tests.
 */
export async function tick(weather: () => Promise<void> = throttledWeatherTick) {
    if (tickInFlight) return;
    tickInFlight = true;
    lastTickAt = Date.now();
    try {
        try {
            await sendDueReminders();
            lastPassAt = Date.now();
            await heartbeat(true);
        } catch (err) {
            console.error('reminder tick error:', err);
            reportError(err, { source: 'reminderTick' });
            await heartbeat(false);
        }
        // Evening-before weather push; runs even when no reminders were due.
        await weather().catch(err => { console.error('weather push tick error:', err); reportError(err, { source: 'weatherPushTick' }); });
    } finally {
        tickInFlight = false;
    }
}

async function sendDueReminders() {
    const now = new Date();
    const cooldownCutoff = new Date(now.getTime() - NOTIFY_COOLDOWN_MS);

    const due = await PlantReminder.find({
        enabled: true,
        nextDueAt: { $lte: now },
        $and: [
            { $or: [{ snoozedUntil: { $exists: false } }, { snoozedUntil: null }, { snoozedUntil: { $lte: now } }] },
            { $or: [{ lastNotifiedAt: { $exists: false } }, { lastNotifiedAt: null }, { lastNotifiedAt: { $lte: cooldownCutoff } }] },
        ],
    }).lean();

    if (due.length === 0) {
        retrying = 0;
        // Once a minute would flood the logs; one line an hour still shows the timer is alive.
        if (now.getTime() - lastIdleLogAt >= 60 * 60 * 1000) {
            lastIdleLogAt = now.getTime();
            console.log('🔔 reminder tick: 0 due');
        }
        return;
    }

    // Batch by user so we look up plant names once per plant
    const plantIds = Array.from(new Set(due.map(r => r.plantId)));
    const plants = await Plant.find({ _id: { $in: plantIds } }).lean();
    const plantById = new Map(plants.map((p: any) => [p._id.toString(), p]));
    const userIds = Array.from(new Set(due.map(r => r.userId)));
    const settingsRows = await UserSettings.find({ userId: { $in: userIds } }).select('userId locale').lean();
    const localeByUser = new Map(settingsRows.map((s: any) => [s.userId, pushLocale(s.locale)]));

    let sent = 0;
    let notified = 0;
    let undelivered = 0;
    let failed = 0;
    let retry = 0;
    for (const r of due) {
        const plant: any = plantById.get(r.plantId);
        // Archived plantings keep their reminders untouched (restoring brings
        // them back as they were) but send nothing while archived.
        if (!plant || plant.archived) continue;
        const copy = pushCopy(r.actionType, plant.name, localeByUser.get(r.userId) ?? pushLocale(null));
        if (!copy) continue;

        try {
            const result = await sendPushToUser(r.userId, {
                title: copy.title,
                body: copy.body,
                tag: `reminder-${r._id}`,
                url: `/plants/${r.plantId}`,
                data: { plantId: r.plantId, actionType: r.actionType, reminderId: (r as any)._id.toString() },
            });
            const stamp = () => PlantReminder.updateOne({ _id: (r as any)._id }, { $set: { lastNotifiedAt: now } });
            sent += result.sent;
            if (result.sent > 0) {
                notified++;
                await stamp();
            } else if (result.subscriptions === 0) {
                // No device to send to. Home still shows the reminder as due; don't retry every minute.
                undelivered++;
                await stamp();
            } else if (now.getTime() - new Date(r.nextDueAt).getTime() > GIVE_UP_AFTER_MS) {
                // Every send failed for 6 hours: the push would arrive too late to help.
                failed++;
                await stamp();
            } else {
                // Every send failed (push service error): leave it due so the next tick retries.
                retry++;
            }
        } catch (err) {
            console.error('reminder push failed:', err);
            reportError(err, { source: 'reminderPush' });
        }
    }

    retrying = retry;
    if (notified + undelivered + failed > 0) {
        await recordStats({ notified, sent, undelivered, failed }, now);
    }
    // Only log a pass that did something: a reminder that is skipped on purpose stays due and would log every minute.
    if (notified + undelivered + failed + retry > 0) {
        console.log(`🔔 reminder tick: ${notified} notified, ${sent} push sent, ${undelivered} no device, ${retry} retrying, ${failed} given up`);
    }
}

/** Adds this pass's outcome to today's counters (UTC day) shown on Admin. */
async function recordStats(c: { notified: number; sent: number; undelivered: number; failed: number }, now: Date) {
    const day = now.toISOString().slice(0, 10);
    await SchedulerStat.updateOne(
        { day },
        { $inc: c, $setOnInsert: { date: new Date(`${day}T00:00:00.000Z`) } },
        { upsert: true },
    );
}

/**
 * Called on every authenticated GraphQL request. Runs a tick at most once every
 * 10 min — covers the case where the host (e.g. Railway hobby) sleeps the dyno
 * and stops the wallclock setInterval. Cheap when debounced, and waking up
 * because of any user activity is exactly when we want to flush notifications.
 */
export function maybeTickFromRequest() {
    if (Date.now() - lastTickAt < REQUEST_TICK_MIN_INTERVAL_MS) return;
    // Fire in the background — never block the request.
    tick().catch(err => { console.error('request-driven reminder tick error:', err); reportError(err, { source: 'reminderTick' }); });
}

export function startReminderScheduler() {
    // Fire on the next whole minute, then every minute. This timer alone keeps
    // reminders on time while the server is up (no external cron needed); the
    // request-driven path above and /api/cron/tick are extra triggers.
    const now = new Date();
    const msUntilNextMinute = (60 - now.getSeconds()) * 1000 - now.getMilliseconds();
    setTimeout(() => {
        tick().catch(err => { console.error('reminder tick error:', err); reportError(err, { source: 'reminderTick' }); });
        setInterval(() => {
            tick().catch(err => { console.error('reminder tick error:', err); reportError(err, { source: 'reminderTick' }); });
        }, SCHEDULER_INTERVAL_MS);
    }, Math.max(0, msUntilNextMinute));
    console.log('⏰ Reminder scheduler started');
}

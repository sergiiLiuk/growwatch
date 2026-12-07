import { reportError } from '../monitoring';
import { PlantReminder, Plant, UserSettings } from '../models';
import { sendPushToUser } from './pushSender';
import { pushCopy, pushLocale } from './pushCopy';
import { weatherPushTick } from './weatherPush';

const NOTIFY_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const REQUEST_TICK_MIN_INTERVAL_MS = 10 * 60 * 1000; // request-driven ticks debounced to 10 min
const SCHEDULER_INTERVAL_MS = 60 * 1000; // the server's own timer: reminders go out within a minute of being due
const WEATHER_MIN_INTERVAL_MS = 10 * 60 * 1000; // the weather check runs at most this often, however often the timer ticks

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
        } catch (err) {
            console.error('reminder tick error:', err);
            reportError(err, { source: 'reminderTick' });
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
            sent += result.sent;
            notified++;
            await PlantReminder.updateOne({ _id: (r as any)._id }, { $set: { lastNotifiedAt: now } });
        } catch (err) {
            console.error('reminder push failed:', err);
            reportError(err, { source: 'reminderPush' });
        }
    }

    console.log(`🔔 reminder tick: ${notified} of ${due.length} due notified, ${sent} push sent`);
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

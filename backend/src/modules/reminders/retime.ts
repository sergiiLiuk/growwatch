import { PlantReminder } from '../../models';
import { NOTIFY_TIME_PATTERN, atLocalTime, resolveTimeZone, wallClock, zonedTimeToUtc } from './schedule';

/**
 * The instant showing `notifyTime` in `toZone` on the local day that `dueAt`
 * falls on in `fromZone`. With fromZone === toZone this is the 3B migration's
 * "keep the due day, move the time".
 */
export function retimeOne(dueAt: Date, notifyTime: string, fromZone: string, toZone: string): Date {
    const from = resolveTimeZone(fromZone);
    const to = resolveTimeZone(toZone);
    if (from === to) return atLocalTime(dueAt, notifyTime, to);
    const [hh, mm] = notifyTime.split(':').map(Number);
    const d = wallClock(dueAt, from);
    return zonedTimeToUtc(d.year, d.month, d.day, hh, mm, to);
}

/**
 * After a user's zone changes, every enabled reminder with a time keeps its
 * local due day and time in the new zone. Rows without a valid notifyTime
 * (legacy) are left alone. Returns the number of rows written.
 */
export async function retimeReminders(userId: string, fromZone: string, toZone: string): Promise<number> {
    const reminders = await PlantReminder.find({ userId, enabled: true }).select('nextDueAt notifyTime').lean();
    let written = 0;
    for (const r of reminders) {
        if (typeof r.notifyTime !== 'string' || !NOTIFY_TIME_PATTERN.test(r.notifyTime) || !r.nextDueAt) continue;
        const current = new Date(r.nextDueAt);
        const next = retimeOne(current, r.notifyTime, fromZone, toZone);
        if (next.getTime() === current.getTime()) continue;
        await PlantReminder.updateOne({ _id: (r as any)._id }, { $set: { nextDueAt: next } });
        written++;
    }
    return written;
}

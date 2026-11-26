/**
 * Compute the next due timestamp. If notifyTime (HH:mm) is provided, the
 * result lands on the next day-of-interval AT that wall-clock time in the
 * server's local timezone. Without notifyTime we just add the interval to
 * `from` and keep the time-of-day unchanged.
 */
export function computeNextDueAt(intervalDays: number, from: Date, notifyTime?: string | null): Date {
    if (!notifyTime || !/^([01]\d|2[0-3]):[0-5]\d$/.test(notifyTime)) {
        return new Date(from.getTime() + intervalDays * 24 * 60 * 60 * 1000);
    }
    const [hh, mm] = notifyTime.split(':').map(Number);
    if (intervalDays === 1) {
        // Daily: next occurrence of HH:mm from `from`. If it hasn't happened
        // today yet, fire today; otherwise tomorrow.
        const target = new Date(from);
        target.setHours(hh, mm, 0, 0);
        if (target.getTime() <= from.getTime()) {
            target.setDate(target.getDate() + 1);
        }
        return target;
    }
    // Multi-day: anchor to (from + intervalDays) at HH:mm.
    const target = new Date(from);
    target.setDate(target.getDate() + intervalDays);
    target.setHours(hh, mm, 0, 0);
    return target;
}

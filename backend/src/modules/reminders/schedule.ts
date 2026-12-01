/**
 * Reminder scheduling. A reminder's notifyTime (HH:mm) is a wall-clock time
 * in the user's time zone (UserSettings.timezone, fallback Europe/Copenhagen).
 *
 * Time-zone maths uses Intl.DateTimeFormat only (no extra dependency): the
 * offset of a zone at an instant is the instant's wall-clock fields read as
 * if they were UTC, minus the instant.
 *
 * DST rule (the same as Temporal's `disambiguation: 'compatible'`):
 * - Gap (spring forward; the time does not exist, e.g. 02:30 on 2026-03-29 in
 *   Copenhagen): the time moves forward by the length of the gap, so 02:30
 *   becomes 03:30 CEST.
 * - Overlap (fall back; the time happens twice, e.g. 02:30 on 2026-10-25 in
 *   Copenhagen): the earlier of the two instants is used (02:30 CEST).
 */

export const DEFAULT_TIME_ZONE = 'Europe/Copenhagen';
export const DEFAULT_NOTIFY_TIME = '08:00';
export const NOTIFY_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const DAY_MS = 24 * 60 * 60 * 1000;
const formatters = new Map<string, Intl.DateTimeFormat>();

/** True when Intl knows the IANA zone name. */
export function isValidTimeZone(timeZone: string | null | undefined): timeZone is string {
    if (!timeZone) return false;
    if (formatters.has(timeZone)) return true;
    try {
        formatter(timeZone);
        return true;
    } catch {
        return false;
    }
}

/** The zone to schedule in: the given one when valid, else Europe/Copenhagen. */
export function resolveTimeZone(timeZone: string | null | undefined): string {
    return isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE;
}

function formatter(timeZone: string): Intl.DateTimeFormat {
    let f = formatters.get(timeZone);
    if (!f) {
        f = new Intl.DateTimeFormat('en-US', {
            timeZone, hourCycle: 'h23',
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit',
        });
        formatters.set(timeZone, f);
    }
    return f;
}

export interface WallClock { year: number; month: number; day: number; hour: number; minute: number; second: number }

/** The wall-clock fields of `date` in `timeZone` (month is 1-12). */
export function wallClock(date: Date, timeZone: string): WallClock {
    const out: Record<string, number> = {};
    for (const part of formatter(timeZone).formatToParts(date)) {
        if (part.type !== 'literal') out[part.type] = Number(part.value);
    }
    return { year: out.year, month: out.month, day: out.day, hour: out.hour, minute: out.minute, second: out.second };
}

/** Milliseconds to add to UTC to get the wall clock in `timeZone` at `date` (+01:00 is 3 600 000). */
export function zoneOffsetMs(date: Date, timeZone: string): number {
    const w = wallClock(date, timeZone);
    const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
    return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * The instant at which the wall clock in `timeZone` reads year-month-day
 * hour:minute (month 1-12; the day may overflow, e.g. 32 January is
 * 1 February). Gaps and overlaps follow the rule in the file header.
 */
export function zonedTimeToUtc(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): Date {
    const localAsUtc = Date.UTC(year, month - 1, day, hour, minute);
    // The offsets in force a day either side; they differ only around a DST change.
    const offsetBefore = zoneOffsetMs(new Date(localAsUtc - DAY_MS), timeZone);
    const offsetAfter = zoneOffsetMs(new Date(localAsUtc + DAY_MS), timeZone);
    const valid = [localAsUtc - offsetBefore, localAsUtc - offsetAfter]
        .filter(t => zoneOffsetMs(new Date(t), timeZone) === localAsUtc - t)
        .sort((a, b) => a - b);
    // Normal time: both candidates are the same instant. Overlap: take the earlier.
    if (valid.length > 0) return new Date(valid[0]);
    // Gap: no instant shows this time. Keeping the offset from before the
    // change lands the length of the gap later (02:30 becomes 03:30).
    return new Date(localAsUtc - offsetBefore);
}

/**
 * Next due time of a reminder.
 * - With a valid notifyTime (HH:mm): that time in `timeZone`, on the local
 *   day `intervalDays` after the local day of `from`. A daily reminder fires
 *   today when the time is still ahead of `from`, otherwise tomorrow.
 * - Without one (legacy rows): exactly `intervalDays` x 24 h after `from`.
 * `anchor` says what `from` is. 'now' (default): counting from the present with
 * nothing done yet, so a daily reminder fires today if its time is still ahead.
 * 'action': `from` is when the care action was done, so the next due is always
 * the local day `intervalDays` later, daily included (watering at 07:59 does
 * not make a daily 08:00 reminder due a minute later).
 * An unknown zone falls back to Europe/Copenhagen.
 */
export function computeNextDueAt(
    intervalDays: number,
    from: Date,
    notifyTime?: string | null,
    timeZone: string = DEFAULT_TIME_ZONE,
    anchor: 'action' | 'now' = 'now',
): Date {
    if (!notifyTime || !NOTIFY_TIME_PATTERN.test(notifyTime)) {
        return new Date(from.getTime() + intervalDays * DAY_MS);
    }
    const zone = resolveTimeZone(timeZone);
    const [hh, mm] = notifyTime.split(':').map(Number);
    const local = wallClock(from, zone);
    if (intervalDays === 1 && anchor === 'now') {
        const today = zonedTimeToUtc(local.year, local.month, local.day, hh, mm, zone);
        if (today.getTime() > from.getTime()) return today;
        return zonedTimeToUtc(local.year, local.month, local.day + 1, hh, mm, zone);
    }
    return zonedTimeToUtc(local.year, local.month, local.day + intervalDays, hh, mm, zone);
}

/**
 * The same local calendar day as `date` in `timeZone`, at `notifyTime` (HH:mm)
 * in that zone. DST gaps/overlaps follow zonedTimeToUtc. Used by the migration
 * to give existing reminders a time without moving their due day.
 */
export function atLocalTime(date: Date, notifyTime: string, timeZone: string): Date {
    const zone = resolveTimeZone(timeZone);
    const [hh, mm] = notifyTime.split(':').map(Number);
    const local = wallClock(date, zone);
    return zonedTimeToUtc(local.year, local.month, local.day, hh, mm, zone);
}

/** The local calendar day of `date` in `timeZone` as a sortable number (20261201). */
export function localDayNumber(date: Date, timeZone: string): number {
    const w = wallClock(date, resolveTimeZone(timeZone));
    return w.year * 10000 + w.month * 100 + w.day;
}

/**
 * A reminder's start: `notifyTime` in `timeZone` on the local day `startOn`
 * (YYYY-MM-DD). Throws `reminder.invalidStart` for a malformed or impossible
 * date, or a day before today in that zone.
 */
export function startOnToUtc(startOn: string, notifyTime: string, timeZone: string, now: Date = new Date()): Date {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startOn);
    if (!m) throw new Error('reminder.invalidStart');
    const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const check = new Date(Date.UTC(year, month - 1, day));
    if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
        throw new Error('reminder.invalidStart');
    }
    const zone = resolveTimeZone(timeZone);
    if (year * 10000 + month * 100 + day < localDayNumber(now, zone)) throw new Error('reminder.invalidStart');
    const [hh, mm] = notifyTime.split(':').map(Number);
    return zonedTimeToUtc(year, month, day, hh, mm, zone);
}

/**
 * `notifyTime` in `timeZone` on the local day `days` after the local day of
 * `date`. Used to project repeated occurrences without DST drift.
 */
export function addLocalDays(date: Date, days: number, notifyTime: string, timeZone: string): Date {
    const zone = resolveTimeZone(timeZone);
    const [hh, mm] = notifyTime.split(':').map(Number);
    const local = wallClock(date, zone);
    return zonedTimeToUtc(local.year, local.month, local.day + days, hh, mm, zone);
}

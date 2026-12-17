import { UsageDaily, User } from '../../models';

const DAY_MS = 86_400_000;

export interface DayActivity { day: string; signups: number; active: number }

/**
 * Sign-ups and active users per UTC day for the last `days` days (oldest first,
 * today last, every day present). Superusers are left out of both counts so the
 * owner's own use doesn't look like a user. "Active" means the user sent at
 * least one usage event that day (see modules/usage).
 */
export async function dailyActivity(now: Date, days: number): Promise<DayActivity[]> {
    const span = Math.min(90, Math.max(1, Math.floor(days)));
    const today = Date.parse(now.toISOString().slice(0, 10));
    const dayKeys = Array.from({ length: span }, (_, i) => new Date(today - (span - 1 - i) * DAY_MS).toISOString().slice(0, 10));
    const from = new Date(Date.parse(dayKeys[0]));

    const [users, superusers, usage] = await Promise.all([
        User.find({ role: { $ne: 'superuser' }, createdAt: { $gte: from } }).select('createdAt').lean(),
        User.find({ role: 'superuser' }).select('_id').lean(),
        UsageDaily.find({ day: { $gte: dayKeys[0] } }).select('day users').lean(),
    ]);
    const skip = new Set(superusers.map(u => u._id.toString()));

    const signups = new Map<string, number>();
    for (const u of users as unknown as { createdAt: Date }[]) {
        const day = new Date(u.createdAt).toISOString().slice(0, 10);
        signups.set(day, (signups.get(day) ?? 0) + 1);
    }
    const active = new Map<string, Set<string>>();
    for (const row of usage) {
        const set = active.get(row.day) ?? new Set<string>();
        for (const id of row.users) if (!skip.has(id)) set.add(id);
        active.set(row.day, set);
    }
    return dayKeys.map(day => ({ day, signups: signups.get(day) ?? 0, active: active.get(day)?.size ?? 0 }));
}

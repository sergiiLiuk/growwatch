import { UserSettings } from '../../models';
import { Ctx, requireUser } from '../../graphql/context';
import { resolveTimeZone, wallClock } from '../reminders/schedule';
import { cachedDays, jobsForDay, JOB_PRIORITY, type ForecastDay, type GreenhouseJob } from '../../services/greenhouseJobs';
import { DEFAULT_FROST_THRESHOLD, DEFAULT_HEAT_THRESHOLD, DEFAULT_WIND_THRESHOLD, LEGACY_FALLBACK } from '../../weatherDefaults';

const KEEP_DONE_DAYS = 7;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const pad = (n: number) => String(n).padStart(2, '0');

export function localDate(now: Date, zone: string): string {
    const w = wallClock(now, zone);
    return `${w.year}-${pad(w.month)}-${pad(w.day)}`;
}

/** Done entries younger than a week, so the list never grows. */
function prune(done: { job: string; day: string }[] | undefined, today: string) {
    const cutoff = new Date(Date.parse(today) - KEEP_DONE_DAYS * 86_400_000).toISOString().slice(0, 10);
    return (done ?? []).filter(d => d.day >= cutoff);
}

/** Today's jobs for a user, given the forecast days. Exported for tests. */
export function todaysJobs(days: ForecastDay[], today: string, s: { frostThreshold?: number | null; heatThreshold?: number | null; windThreshold?: number | null }, done: { job: string; day: string }[] = []): GreenhouseJob[] {
    const i = Math.max(0, days.findIndex(d => d.date === today));
    const jobs = jobsForDay(days, i, {
        frost: s.frostThreshold ?? DEFAULT_FROST_THRESHOLD,
        heat: s.heatThreshold ?? DEFAULT_HEAT_THRESHOLD,
        wind: s.windThreshold ?? DEFAULT_WIND_THRESHOLD,
    });
    return jobs.filter(j => !done.some(d => d.job === j.job && d.day === j.day));
}

export const resolvers = {
    Query: {
        greenhouseJobs: async (_: any, __: any, ctx: Ctx) => {
            if (!ctx.user) return [];
            const s = await UserSettings.findOne({ userId: ctx.user.userId }).lean();
            if (!s || s.alertsEnabled === false) return [];
            const loc: any = s.location;
            if (typeof loc?.lat !== 'number' || typeof loc?.lng !== 'number') return [];
            if (loc.lat === LEGACY_FALLBACK.lat && loc.lng === LEGACY_FALLBACK.lng) return [];
            const days = await cachedDays(loc.lat, loc.lng);
            if (!days) return [];
            const today = localDate(new Date(), resolveTimeZone(s.timezone));
            return todaysJobs(days, today, s, s.jobsDone ?? []);
        },
    },
    Mutation: {
        markGreenhouseJobDone: async (_: any, { job, day }: { job: string; day: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            if (!JOB_PRIORITY.includes(job as any) || !DAY_PATTERN.test(day)) throw new Error('place.invalidJob');
            const s = await UserSettings.findOne({ userId: user.userId }).select('jobsDone timezone').lean();
            const today = localDate(new Date(), resolveTimeZone(s?.timezone));
            const done = prune(s?.jobsDone, today).filter(d => !(d.job === job && d.day === day));
            done.push({ job, day });
            await UserSettings.updateOne({ userId: user.userId }, { $set: { jobsDone: done } }, { upsert: true });
            return true;
        },
        unmarkGreenhouseJobDone: async (_: any, { job, day }: { job: string; day: string }, ctx: Ctx) => {
            const user = requireUser(ctx);
            await UserSettings.updateOne({ userId: user.userId }, { $pull: { jobsDone: { job, day } } });
            return true;
        },
    },
};

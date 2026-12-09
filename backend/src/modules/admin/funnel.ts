import { Plant, PlantAction, User, WaitlistEntry } from '../../models';
import { entryFeatures } from '../waitlist/resolvers';

const DAY_MS = 86_400_000;

export interface Stage { count: number; of: number; pending: number; target: number }
export interface Funnel {
    start: string;
    signups: number;
    activation: Stage;
    retention: Stage;
    proInterest: Stage;
    topFeatures: { feature: string | null; count: number }[];
    /** Non-empty waitlist wishes, newest first. Not limited to counted accounts. */
    wishes: { text: string; joinedAt: string; locale: string | null }[];
}

/**
 * Launch funnel for the Admin page. Counts only role `user` accounts created at
 * or after `start` (default: the earliest such account). Accounts too new for a
 * stage to be judged are reported as `pending`, never as failures.
 *
 * Loads the counted users' plants and actions in two queries and evaluates the
 * windows in memory: fine at launch scale (hundreds of users); move to
 * aggregation pipelines if the user base grows by orders of magnitude.
 */
export async function computeFunnel(now: Date, start?: Date): Promise<Funnel> {
    const users = await User.find({ role: 'user', ...(start ? { createdAt: { $gte: start } } : {}) })
        .select('createdAt').lean() as unknown as { _id: any; createdAt: Date }[];
    const created = new Map(users.map(u => [u._id.toString(), new Date(u.createdAt).getTime()]));
    const ids = [...created.keys()];
    const effectiveStart = start ?? (users.length ? new Date(Math.min(...created.values())) : now);

    const [plants, actions, waitlist] = await Promise.all([
        Plant.find({ userId: { $in: ids } }).select('userId createdAt').lean() as unknown as Promise<{ userId: string; createdAt: Date }[]>,
        PlantAction.find({ userId: { $in: ids } }).select('userId createdAt').lean() as unknown as Promise<{ userId: string; createdAt: Date }[]>,
        WaitlistEntry.find({}).select('userId topFeature features wish joinedAt locale').lean(),
    ]);
    const plantTimes = group(plants);
    const actionTimes = group(actions);
    const waitlisted = new Set(waitlist.map(w => w.userId));

    const nowMs = now.getTime();
    const inWindow = (times: number[] | undefined, from: number, to: number) => !!times?.some(t => t >= from && t < to);

    const matureForActivation = ids.filter(id => created.get(id)! <= nowMs - 7 * DAY_MS);
    const activated = matureForActivation.filter(id => {
        const c = created.get(id)!;
        return inWindow(plantTimes.get(id), c, c + 7 * DAY_MS) && inWindow(actionTimes.get(id), c, c + 7 * DAY_MS);
    });

    const activatedAll = new Set(activated);
    const matureForRetention = activated.filter(id => created.get(id)! <= nowMs - 28 * DAY_MS);
    const retained = matureForRetention.filter(id => {
        const c = created.get(id)!;
        return inWindow(actionTimes.get(id), c + 21 * DAY_MS, c + 28 * DAY_MS);
    });

    const interested = retained.filter(id => waitlisted.has(id));

    const byFeature = new Map<string | null, number>();
    const bump = (f: string | null) => byFeature.set(f, (byFeature.get(f) ?? 0) + 1);
    // Several picks per person count once each; no pick counts as "no preference" (null).
    for (const w of waitlist) {
        const picked = entryFeatures(w);
        if (picked.length) picked.forEach(bump); else bump(null);
    }
    const topFeatures = [...byFeature].map(([feature, count]) => ({ feature, count })).sort((a, b) => b.count - a.count);

    const wishes = waitlist
        .filter(w => w.wish)
        .sort((a, b) => new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime())
        .map(w => ({ text: w.wish!, joinedAt: new Date(w.joinedAt).toISOString(), locale: w.locale ?? null }));

    return {
        start: effectiveStart.toISOString(),
        signups: ids.length,
        activation: { count: activated.length, of: matureForActivation.length, pending: ids.length - matureForActivation.length, target: 0.4 },
        retention: { count: retained.length, of: matureForRetention.length, pending: activatedAll.size - matureForRetention.length, target: 0.25 },
        proInterest: { count: interested.length, of: retained.length, pending: 0, target: 0.2 },
        topFeatures,
        wishes,
    };
}

/**
 * The most common names typed for "Other" crops (case-insensitive, all
 * accounts), so the crop list can grow with what people actually grow.
 */
export async function topOtherCrops(limit = 10): Promise<{ name: string; count: number }[]> {
    const rows = await Plant.aggregate([
        { $match: { type: 'OTHER', cropName: { $type: 'string', $ne: '' } } },
        { $group: { _id: { $toLower: { $trim: { input: '$cropName' } } }, name: { $first: { $trim: { input: '$cropName' } } }, count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
        { $limit: limit },
    ]);
    return rows.map(r => ({ name: r.name as string, count: r.count as number }));
}

function group(rows: { userId: string; createdAt: Date }[]): Map<string, number[]> {
    const out = new Map<string, number[]>();
    for (const r of rows) {
        const t = new Date(r.createdAt).getTime();
        const list = out.get(r.userId);
        if (list) list.push(t); else out.set(r.userId, [t]);
    }
    return out;
}

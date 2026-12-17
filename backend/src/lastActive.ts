import { User } from './models';

/** Last active is kept to within this much; also the per-process throttle in index.ts. */
export const LAST_ACTIVE_STEP_MS = 5 * 60 * 1000;

/** Record that the user used the app; one write per user per 5 minutes at most (atomic filter). */
export async function touchLastActive(userId: string, now: Date = new Date()): Promise<void> {
    await User.updateOne(
        { _id: userId, $or: [{ lastActiveAt: { $exists: false } }, { lastActiveAt: null }, { lastActiveAt: { $lte: new Date(now.getTime() - LAST_ACTIVE_STEP_MS) } }] },
        { $set: { lastActiveAt: now } },
    );
}

import { User } from './models';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Record that the user used the app; one write per user per day at most (atomic filter). */
export async function touchLastActive(userId: string, now: Date = new Date()): Promise<void> {
    await User.updateOne(
        { _id: userId, $or: [{ lastActiveAt: { $exists: false } }, { lastActiveAt: null }, { lastActiveAt: { $lte: new Date(now.getTime() - DAY_MS) } }] },
        { $set: { lastActiveAt: now } },
    );
}

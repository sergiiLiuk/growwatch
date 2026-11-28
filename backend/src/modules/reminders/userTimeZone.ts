import { UserSettings } from '../../models';
import { resolveTimeZone } from './schedule';

/** The user's saved IANA zone, or Europe/Copenhagen when none (or an unknown one) is saved. */
export async function userTimeZone(userId: string): Promise<string> {
    const settings = await UserSettings.findOne({ userId }).select('timezone').lean();
    return resolveTimeZone(settings?.timezone);
}

import { PlantAction, PlantActionType, ReminderActionType } from '../../models';
import { computeNextDueAt } from './schedule';

const REMINDER_ACTIONS: readonly string[] = ['water', 'fertilize', 'note'];

/** True for the action types that have reminders (water, fertilize, note). */
export function isReminderAction(type: PlantActionType | string): type is ReminderActionType {
    return REMINDER_ACTIONS.includes(type);
}

export interface ReminderTiming {
    plantId: string;
    userId: string;
    actionType: ReminderActionType;
    intervalDays: number;
    notifyTime?: string | null;
}

/**
 * nextDueAt counted from the newest action of the reminder's type on its
 * planting, or from `now` when there is none.
 */
export async function nextDueFromLastAction(r: ReminderTiming, timeZone: string, now: Date = new Date()): Promise<Date> {
    const last = await PlantAction.findOne({ plantId: r.plantId, userId: r.userId, type: r.actionType })
        .sort({ createdAt: -1 }).lean();
    return last
        ? computeNextDueAt(r.intervalDays, new Date(last.createdAt), r.notifyTime, timeZone, 'action')
        : computeNextDueAt(r.intervalDays, now, r.notifyTime, timeZone, 'now');
}

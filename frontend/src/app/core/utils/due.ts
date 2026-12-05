import dayjs, { Dayjs } from 'dayjs';
import type { PlantReminder, ReminderActionType } from '../services/reminder.service';

/** When a reminder next needs doing: its due time, or the end of a snooze that runs past it. */
export function reminderDueAt(r: PlantReminder): Dayjs {
  return dayjs(r.snoozedUntil && dayjs(r.snoozedUntil).isAfter(r.nextDueAt) ? r.snoozedUntil : r.nextDueAt);
}

/**
 * Reminders that need doing now: enabled, on an active planting, their time has passed
 * (a 23:00 reminder is not due at 10:00) and not snoozed into the future.
 */
export function dueReminders(reminders: readonly PlantReminder[], activePlantIds: ReadonlySet<string>, now: Dayjs = dayjs()): PlantReminder[] {
  return reminders.filter(r => {
    if (!r.enabled || !activePlantIds.has(r.plantId)) return false;
    if (r.snoozedUntil && dayjs(r.snoozedUntil).isAfter(now)) return false;
    return !dayjs(r.nextDueAt).isAfter(now);
  });
}

/** Whole days a due reminder is past its day (0 = due today). */
export function overdueDays(r: PlantReminder, now: Dayjs = dayjs()): number {
  return Math.max(0, now.startOf('day').diff(dayjs(r.nextDueAt).startOf('day'), 'day'));
}

export type CareStatusWhen = 'overdue' | 'today' | 'tomorrow';
export interface CareStatus { actionType: ReminderActionType; when: CareStatusWhen; }

/**
 * One status per planting from its enabled reminders: the most overdue due one,
 * else the soonest coming today or tomorrow. Plantings with nothing that soon get none.
 */
export function careStatusByPlant(reminders: readonly PlantReminder[], activePlantIds: ReadonlySet<string>, now: Dayjs = dayjs()): Map<string, CareStatus> {
  const due = new Set(dueReminders(reminders, activePlantIds, now).map(r => r.id));
  const byPlant = new Map<string, PlantReminder[]>();
  for (const r of reminders) {
    if (!r.enabled || !activePlantIds.has(r.plantId)) continue;
    byPlant.set(r.plantId, [...(byPlant.get(r.plantId) ?? []), r]);
  }
  const today = now.startOf('day');
  const out = new Map<string, CareStatus>();
  for (const [plantId, mine] of byPlant) {
    const sorted = [...mine].sort((a, b) => reminderDueAt(a).valueOf() - reminderDueAt(b).valueOf());
    const dueNow = sorted.filter(r => due.has(r.id));
    if (dueNow.length > 0) {
      const r = dueNow[0];
      out.set(plantId, { actionType: r.actionType, when: overdueDays(r, now) > 0 ? 'overdue' : 'today' });
      continue;
    }
    const next = sorted[0];
    const days = reminderDueAt(next).startOf('day').diff(today, 'day');
    if (days <= 1) out.set(plantId, { actionType: next.actionType, when: days <= 0 ? 'today' : 'tomorrow' });
  }
  return out;
}

const ACTION_KEY: Record<ReminderActionType, string> = { water: 'home.reminderWater', fertilize: 'home.reminderFertilize', note: 'home.reminderNote' };
const WHEN_KEY: Record<CareStatusWhen, string> = { overdue: 'home.plantStatusOverdue', today: 'home.plantStatusToday', tomorrow: 'home.plantStatusTomorrow' };

/** "Water overdue" / "Fertilize today" / "Water tomorrow", with the caller's translate function. */
export function careStatusLabel(s: CareStatus, t: (key: string, params?: Record<string, unknown>) => string): string {
  return t(WHEN_KEY[s.when], { action: t(ACTION_KEY[s.actionType]) });
}

/** "2 due today · 1 overdue" for a group of plantings (a bed); `today` leaves the overdue ones out. */
export function dueCounts(due: readonly PlantReminder[], plantIds: ReadonlySet<string>, now: Dayjs = dayjs()): { today: number; overdue: number } {
  const mine = due.filter(r => plantIds.has(r.plantId));
  const overdue = mine.filter(r => overdueDays(r, now) > 0).length;
  return { today: mine.length - overdue, overdue };
}

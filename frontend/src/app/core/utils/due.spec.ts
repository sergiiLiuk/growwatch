import dayjs from 'dayjs';
import { describe, expect, it } from 'vitest';
import type { PlantReminder } from '../services/reminder.service';
import { careStatusByPlant, dueCounts, dueReminders, overdueDays } from './due';

const NOW = dayjs('2026-12-05T10:00:00');
const r = (id: string, plantId: string, nextDueAt: string, over: Partial<PlantReminder> = {}): PlantReminder => ({
  id, plantId, actionType: 'water', intervalDays: 2, notifyTime: null, nextDueAt: new Date(nextDueAt),
  snoozedUntil: null, enabled: true, once: false, ...over,
});
const active = new Set(['a', 'b', 'c']);

describe('dueReminders', () => {
  it('keeps enabled reminders of active plantings whose time has passed and that are not snoozed', () => {
    const list = [
      r('due', 'a', '2026-12-05T08:00:00'),
      r('later', 'a', '2026-12-05T23:00:00'),
      r('off', 'a', '2026-12-04T08:00:00', { enabled: false }),
      r('archived', 'x', '2026-12-04T08:00:00'),
      r('snoozed', 'b', '2026-12-04T08:00:00', { snoozedUntil: new Date('2026-12-05T15:00:00') }),
    ];
    expect(dueReminders(list, active, NOW).map(x => x.id)).toEqual(['due']);
  });
});

describe('overdueDays', () => {
  it('counts whole days past the due day', () => {
    expect(overdueDays(r('x', 'a', '2026-12-05T08:00:00'), NOW)).toBe(0);
    expect(overdueDays(r('x', 'a', '2026-12-03T22:00:00'), NOW)).toBe(2);
  });
});

describe('careStatusByPlant', () => {
  it('gives the most overdue due task, else the next one today or tomorrow, else nothing', () => {
    const map = careStatusByPlant([
      r('a1', 'a', '2026-12-03T08:00:00', { actionType: 'fertilize' }),
      r('a2', 'a', '2026-12-05T08:00:00'),
      r('b1', 'b', '2026-12-06T08:00:00'),
      r('c1', 'c', '2026-12-09T08:00:00'),
    ], active, NOW);
    expect(map.get('a')).toEqual({ actionType: 'fertilize', when: 'overdue' });
    expect(map.get('b')).toEqual({ actionType: 'water', when: 'tomorrow' });
    expect(map.has('c')).toBe(false);
  });
});

describe('dueCounts', () => {
  it('splits a bed into due today and overdue', () => {
    const due = dueReminders([
      r('1', 'a', '2026-12-05T08:00:00'),
      r('2', 'a', '2026-12-02T08:00:00'),
      r('3', 'b', '2026-12-05T09:00:00'),
    ], active, NOW);
    expect(dueCounts(due, new Set(['a']), NOW)).toEqual({ today: 1, overdue: 1 });
    expect(dueCounts(due, new Set(['c']), NOW)).toEqual({ today: 0, overdue: 0 });
  });
});

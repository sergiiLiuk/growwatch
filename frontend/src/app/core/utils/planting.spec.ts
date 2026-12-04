import { describe, expect, it } from 'vitest';
import dayjs from 'dayjs';
import {
  displayName, sortCropsForPicker, reminderIntervalFor, REMINDER_CHOICES, defaultPlantingForm,
  homeNextStep, formatPlantedDate, formatReminderDay,
} from './planting';
import type { Plant, PlantTypeOption } from '../services/plant.service';
import type { PlantReminder } from '../services/reminder.service';

function plant(id: string, extra: Partial<Plant> = {}): Plant {
  return {
    id, name: id, type: 'TOMATO', plantedDate: new Date('2026-03-01'), count: 1,
    monitored: true, archived: false, archivedAt: null, code: null, care: null, harvestSummary: null,
    cropName: null, variety: null, startedFrom: null, createdAt: null, ...extra,
  };
}

function reminder(id: string, plantId: string, extra: Partial<PlantReminder> = {}): PlantReminder {
  return {
    id, plantId, actionType: 'water', intervalDays: 2, notifyTime: '08:00',
    nextDueAt: new Date('2026-11-30T08:00:00'), snoozedUntil: null, enabled: true, once: false, ...extra,
  };
}

const OPTIONS: PlantTypeOption[] = [
  { value: 'TOMATO', label: 'Tomato', group: 'Fruiting vegetables' },
  { value: 'PEPPER', label: 'Pepper', group: 'Fruiting vegetables' },
  { value: 'LETTUCE', label: 'Lettuce', group: 'Leafy greens' },
  { value: 'BASIL', label: 'Basil', group: 'Herbs' },
];
const LABELS: Record<string, string[]> = {
  TOMATO: ['Tomato', 'Tomatoes'], PEPPER: ['Pepper', 'Peppers'],
  LETTUCE: ['Lettuce', 'Lettuce'], BASIL: ['Basil', 'Basil'],
};
const labels = (t: string) => LABELS[t] ?? [t];

describe('displayName', () => {
  it('joins the crop and variety', () => {
    expect(displayName('Tomatoes', 'Sungold')).toBe('Tomatoes · Sungold');
  });
  it('uses the crop alone without a variety', () => {
    expect(displayName('Tomatoes', null)).toBe('Tomatoes');
    expect(displayName('Tomatoes', '   ')).toBe('Tomatoes');
  });
  it('works with a typed crop name', () => {
    expect(displayName('Carrot', 'Nantes')).toBe('Carrot · Nantes');
    expect(displayName(' Carrot ', '')).toBe('Carrot');
  });
});

describe('sortCropsForPicker', () => {
  it('keeps the catalogue order when nothing was planted', () => {
    expect(sortCropsForPicker(OPTIONS, [], '', labels)).toEqual(['TOMATO', 'PEPPER', 'LETTUCE', 'BASIL']);
  });
  it('puts planted crops first, most recent first', () => {
    const planted = [
      plant('a', { type: 'LETTUCE', createdAt: new Date('2026-05-01') }),
      plant('b', { type: 'BASIL', createdAt: new Date('2026-06-01') }),
      plant('c', { type: 'LETTUCE', createdAt: new Date('2026-04-01') }),
    ];
    expect(sortCropsForPicker(OPTIONS, planted, '', labels)).toEqual(['BASIL', 'LETTUCE', 'TOMATO', 'PEPPER']);
  });
  it('treats plantings without createdAt as the oldest', () => {
    const planted = [plant('a', { type: 'PEPPER' }), plant('b', { type: 'BASIL', createdAt: new Date('2026-06-01') })];
    expect(sortCropsForPicker(OPTIONS, planted, '', labels)).toEqual(['BASIL', 'PEPPER', 'TOMATO', 'LETTUCE']);
  });
  it('never lists OTHER and ignores crops missing from the catalogue', () => {
    const planted = [plant('a', { type: 'OTHER', cropName: 'Carrot' }), plant('b', { type: 'MINT' })];
    expect(sortCropsForPicker(OPTIONS, planted, '', labels)).toEqual(['TOMATO', 'PEPPER', 'LETTUCE', 'BASIL']);
  });
  it('filters on singular and plural labels, ignoring case', () => {
    expect(sortCropsForPicker(OPTIONS, [], 'toma', labels)).toEqual(['TOMATO']);
    expect(sortCropsForPicker(OPTIONS, [], 'PEPPERS', labels)).toEqual(['PEPPER']);
    expect(sortCropsForPicker(OPTIONS, [], '  ', labels)).toHaveLength(4);
    expect(sortCropsForPicker(OPTIONS, [], 'zzz', labels)).toEqual([]);
  });
});

describe('reminderIntervalFor', () => {
  it('maps each choice to days', () => {
    expect(REMINDER_CHOICES.map(reminderIntervalFor)).toEqual([1, 2, 3, 7, null]);
  });
});

describe('defaultPlantingForm', () => {
  it('defaults to one plant, today, no start type, every 2 days', () => {
    expect(defaultPlantingForm(dayjs('2026-11-27'))).toEqual({
      variety: '', count: 1, date: '2026-11-27', startedFrom: null, reminder: 'every2',
    });
  });
});

describe('homeNextStep', () => {
  const base = { plants: [] as Plant[], plantsLoading: false, plantsError: false, reminders: [] as PlantReminder[] | null, dueCount: 0 };

  it('shows nothing while plants load or after a failed first load', () => {
    expect(homeNextStep({ ...base, plantsLoading: true }).kind).toBe('hidden');
    expect(homeNextStep({ ...base, plantsError: true }).kind).toBe('hidden');
  });
  it('asks for a first planting when there are none', () => {
    expect(homeNextStep(base).kind).toBe('noPlantings');
  });
  it('shows nothing while reminders load', () => {
    expect(homeNextStep({ ...base, plants: [plant('a')], reminders: null }).kind).toBe('hidden');
  });
  it('asks for a reminder on the most recently added planting', () => {
    const plants = [
      plant('old', { createdAt: new Date('2026-04-01') }),
      plant('new', { createdAt: new Date('2026-06-01') }),
      plant('legacy'),
    ];
    const disabled = reminder('r', 'old', { enabled: false });
    const orphan = reminder('o', 'gone');
    const step = homeNextStep({ ...base, plants, reminders: [disabled, orphan] });
    expect(step).toEqual({ kind: 'noReminders', plant: plants[1] });
  });
  it('hides the reminder card while "Not now" is in effect, and brings it back after', () => {
    const plants = [plant('a')];
    const now = new Date('2026-12-01T12:00:00Z');
    const snoozed = { ...base, plants, now, nudgeSnoozedUntil: new Date('2026-12-15T12:00:00Z') };
    expect(homeNextStep(snoozed).kind).toBe('hidden');
    expect(homeNextStep({ ...snoozed, now: new Date('2026-12-16T12:00:00Z') }).kind).toBe('noReminders');
  });
  it('needs attention when something is due', () => {
    const step = homeNextStep({ ...base, plants: [plant('a')], reminders: [reminder('r', 'a')], dueCount: 1 });
    expect(step.kind).toBe('attention');
  });
  it('is caught up and names the soonest reminder, counting snoozes', () => {
    const plants = [plant('a', { name: 'Tomatoes' }), plant('b', { name: 'Basil' })];
    const reminders = [
      reminder('r1', 'a', { nextDueAt: new Date('2026-11-29T08:00:00'), snoozedUntil: new Date('2026-12-05T08:00:00') }),
      reminder('r2', 'b', { nextDueAt: new Date('2026-12-01T08:00:00'), actionType: 'fertilize' }),
    ];
    expect(homeNextStep({ ...base, plants, reminders })).toEqual({
      kind: 'caughtUp',
      next: { plantId: 'b', plantName: 'Basil', actionType: 'fertilize', dueAt: new Date('2026-12-01T08:00:00') },
    });
  });
  it('hides the caught-up card until the reminder it named, unless a sooner one comes up', () => {
    const plants = [plant('a'), plant('b')];
    const due = new Date('2026-12-07T08:00:00Z');
    const hidden = { ...base, plants, reminders: [reminder('r', 'a', { nextDueAt: due })], now: new Date('2026-12-04T20:00:00Z'), caughtUpHiddenUntil: due };
    expect(homeNextStep(hidden).kind).toBe('hidden');
    // A new reminder sooner than the hidden one: the card is back.
    const sooner = reminder('s', 'b', { nextDueAt: new Date('2026-12-05T08:00:00Z') });
    expect(homeNextStep({ ...hidden, reminders: [...hidden.reminders, sooner] }).kind).toBe('caughtUp');
    // Once that time has passed (and the task was done), the card shows the next one.
    expect(homeNextStep({ ...hidden, reminders: [reminder('r', 'a', { nextDueAt: new Date('2026-12-09T08:00:00Z') })], now: new Date('2026-12-07T09:00:00Z') }).kind).toBe('caughtUp');
  });
});

describe('formatPlantedDate', () => {
  const now = dayjs('2026-11-27');
  it('shows day and short month this year', () => {
    expect(formatPlantedDate(new Date('2026-04-01T12:00:00'), 'en', now)).toBe('1 Apr');
  });
  it('adds the year for other years', () => {
    expect(formatPlantedDate(new Date('2025-04-01T12:00:00'), 'en', now)).toBe('1 Apr 2025');
  });
  it('uses Danish month names', () => {
    expect(formatPlantedDate(new Date('2026-04-01T12:00:00'), 'da', now)).toMatch(/apr/i);
  });
});

describe('formatReminderDay', () => {
  const now = dayjs('2026-11-27T10:00:00'); // a Friday
  it('uses the weekday within the next week', () => {
    expect(formatReminderDay(new Date('2026-11-28T08:00:00'), 'en', now)).toBe('Saturday');
    expect(formatReminderDay(new Date('2026-11-28T08:00:00'), 'da', now)).toBe('lørdag');
  });
  it('uses the date further ahead', () => {
    expect(formatReminderDay(new Date('2026-12-10T08:00:00'), 'en', now)).toBe('10 Dec');
  });
});

describe('previousVarieties', () => {
  it('lists earlier varieties of the same crop, newest first, without duplicates', async () => {
    const { previousVarieties } = await import('./planting');
    const planted = [
      { type: 'TOMATO', variety: 'Sungold', createdAt: '2025-04-01' },
      { type: 'TOMATO', variety: 'Gardener’s Delight', createdAt: '2026-04-01' },
      { type: 'TOMATO', variety: 'sungold', createdAt: '2024-04-01' },
      { type: 'PEPPER', variety: 'Hungarian Wax', createdAt: '2026-05-01' },
      { type: 'OTHER', cropName: 'Okra', variety: 'Clemson', createdAt: '2026-05-01' },
    ];
    expect(previousVarieties(planted, { type: 'TOMATO', cropName: null })).toEqual(['Gardener’s Delight', 'Sungold']);
    expect(previousVarieties(planted, { type: 'OTHER', cropName: 'okra ' })).toEqual(['Clemson']);
    expect(previousVarieties(planted, { type: 'CHILI', cropName: null })).toEqual([]);
  });
});

import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of } from 'rxjs';
import dayjs from 'dayjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlantRemindersComponent } from './plant-reminders.component';
import { PlantPageStore } from './plant-page.store';
import { PlantReminder, ReminderService } from '../../../core/services/reminder.service';
import { PushService } from '../../../core/services/push.service';
import { ToastService } from '../../../core/services/toast.service';

const en = {
  reminders: {
    title: 'Reminders', off: 'Off', next: 'Next', atTime: 'at', repeat: 'Repeat', once: 'Once',
    everyDays: 'Every {{ n }} days', everyDaysOne: 'Every day', switchLabel: '{{ label }} reminder',
    startLabel: '{{ label }}: next reminder day', repeatLabel: '{{ label }}: repeat', timeLabel: '{{ label }} time',
    dueNow: 'Due now', dueToday: 'Due today', dueTomorrow: 'Due tomorrow', dueInDays: 'Due in {{ n }} days', dueInDaysOne: 'Due in 1 day',
    markDone: 'Mark done', snooze: 'Snooze',
  },
  actions: { water: 'Water', fertilize: 'Fertilize', note: 'Note' },
};

const reminder = (over: Partial<PlantReminder> = {}): PlantReminder => ({
  id: 'r1', plantId: 'p1', actionType: 'water', intervalDays: 3, notifyTime: '08:00',
  nextDueAt: dayjs().add(3, 'day').hour(8).minute(0).toDate(), snoozedUntil: null, enabled: true, once: false, ...over,
});

describe('PlantRemindersComponent: Next day and Repeat', () => {
  const api = { set: vi.fn(), snooze: vi.fn() };
  const store = { plantId: signal('p1'), reminders: signal<PlantReminder[]>([]), refreshReminders: vi.fn(), log: vi.fn(), noteRequested: signal(false) };

  const render = (r: PlantReminder) => {
    store.reminders.set([r]);
    const f = TestBed.createComponent(PlantRemindersComponent);
    f.detectChanges();
    return f;
  };
  const el = (f: { nativeElement: HTMLElement }, sel: string) => f.nativeElement.querySelector(sel) as HTMLInputElement & HTMLSelectElement;

  beforeEach(async () => {
    api.set.mockReset().mockImplementation((_p: string, type: string, days: number, enabled: boolean, time: string, opts: any) =>
      of(reminder({ actionType: type as any, intervalDays: days, enabled, notifyTime: time, once: opts?.once ?? false })));
    await TestBed.configureTestingModule({
      imports: [PlantRemindersComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [
        { provide: PlantPageStore, useValue: store },
        { provide: ReminderService, useValue: api },
        { provide: PushService, useValue: { isSupported: () => false, enabled: signal(true), known: signal(true), prepare: vi.fn() } },
        { provide: ToastService, useValue: { error: vi.fn(), success: vi.fn() } },
      ],
    }).compileComponents();
  });

  it('shows the next reminder day, never before today', () => {
    const f = render(reminder());
    expect(el(f, '#reminder-start-water').value).toBe(dayjs().add(3, 'day').format('YYYY-MM-DD'));
    const overdue = render(reminder({ nextDueAt: dayjs().subtract(2, 'day').toDate() }));
    expect(el(overdue, '#reminder-start-water').value).toBe(dayjs().format('YYYY-MM-DD'));
    expect(el(overdue, '#reminder-start-water').min).toBe(dayjs().format('YYYY-MM-DD'));
  });

  it('saves a chosen later day as the start', () => {
    const f = render(reminder());
    const input = el(f, '#reminder-start-water');
    const day = dayjs().add(10, 'day').format('YYYY-MM-DD');
    input.value = day;
    input.dispatchEvent(new Event('change'));
    expect(api.set).toHaveBeenCalledWith('p1', 'water', 3, true, '08:00', { startOn: day });
  });

  it('snaps a past or empty day back without saving', () => {
    const f = render(reminder());
    const input = el(f, '#reminder-start-water');
    const shown = input.value;
    for (const bad of [dayjs().subtract(1, 'day').format('YYYY-MM-DD'), '']) {
      input.value = bad;
      input.dispatchEvent(new Event('change'));
      expect(input.value).toBe(shown);
    }
    expect(api.set).not.toHaveBeenCalled();
  });

  it('offers Once first in Repeat and saves it as a one-time reminder, keeping the interval', () => {
    const f = render(reminder());
    const select = el(f, '#reminder-repeat-water');
    expect(select.options[0].textContent!.trim()).toBe('Once');
    expect(select.options[1].textContent!.trim()).toBe('Every day');
    select.value = select.options[0].value;
    select.dispatchEvent(new Event('change'));
    expect(api.set).toHaveBeenCalledWith('p1', 'water', 3, true, '08:00', { once: true });
  });

  it('switching back to a number makes it repeat again', async () => {
    const f = render(reminder({ once: true }));
    await f.whenStable();
    f.detectChanges();
    const select = el(f, '#reminder-repeat-water');
    expect(select.selectedIndex).toBe(0);
    select.value = select.options[4].value;
    select.dispatchEvent(new Event('change'));
    expect(api.set).toHaveBeenCalledWith('p1', 'water', 5, true, '08:00', { once: false });
  });
});

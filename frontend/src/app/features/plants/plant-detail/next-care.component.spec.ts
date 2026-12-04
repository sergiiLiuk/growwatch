import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of } from 'rxjs';
import dayjs from 'dayjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextCareComponent } from './next-care.component';
import { PlantPageStore } from './plant-page.store';
import { PlantReminder, ReminderService } from '../../../core/services/reminder.service';
import { ToastService } from '../../../core/services/toast.service';

const en = {
  plantDetail: {
    nextCare: {
      label: 'Next care', dueToday: 'Due today', overdue: '{{ n }} days overdue', overdueOne: '1 day overdue',
      waterTitle: 'Time to water', fertilizeTitle: 'Time to fertilize', noteTitle: 'Time for a note',
      waterHint: 'Check the soil', fertilizeHint: 'Feed', noteHint: 'Write',
      waterDo: 'Log watering', fertilizeDo: 'Log fertilizing', noteDo: 'Add note',
    },
  },
  reminders: { snooze: 'Snooze 1d' },
};

const reminder = (over: Partial<PlantReminder> = {}): PlantReminder => ({
  id: 'r1', plantId: 'p1', actionType: 'water', intervalDays: 3, notifyTime: '08:00',
  nextDueAt: dayjs().subtract(1, 'day').toDate(), snoozedUntil: null, enabled: true, once: false, ...over,
});

describe('NextCareComponent', () => {
  const api = { snooze: vi.fn() };
  const store = { reminders: signal<PlantReminder[]>([]), busy: signal(new Set()), log: vi.fn(), noteRequested: signal(false) };

  const render = (list: PlantReminder[]) => {
    store.reminders.set(list);
    const f = TestBed.createComponent(NextCareComponent);
    f.detectChanges();
    return f;
  };
  const button = (f: { nativeElement: HTMLElement }, text: string) =>
    [...f.nativeElement.querySelectorAll('button')].find(b => b.textContent!.includes(text)) as HTMLButtonElement;

  beforeEach(async () => {
    vi.clearAllMocks();
    store.noteRequested.set(false);
    await TestBed.configureTestingModule({
      imports: [NextCareComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [
        { provide: PlantPageStore, useValue: store },
        { provide: ReminderService, useValue: api },
        { provide: ToastService, useValue: { error: vi.fn(), success: vi.fn() } },
      ],
    }).compileComponents();
  });

  it('appears when a reminder comes due while the page is open', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    try {
      const f = render([reminder({ nextDueAt: dayjs().add(30, 'second').toDate() })]);
      expect(f.nativeElement.querySelector('[data-testid=next-care]')).toBeNull();
      vi.advanceTimersByTime(61_000);
      f.detectChanges();
      expect(f.nativeElement.querySelector('[data-testid=next-care]')).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('is hidden when nothing is due', () => {
    const f = render([reminder({ nextDueAt: dayjs().add(2, 'day').toDate() })]);
    expect(f.nativeElement.querySelector('[data-testid=next-care]')).toBeNull();
  });

  it('shows the most overdue reminder and logs it with the main button', () => {
    const f = render([
      reminder({ id: 'r2', actionType: 'fertilize', nextDueAt: dayjs().subtract(3, 'hour').toDate() }),
      reminder(),
    ]);
    const text = f.nativeElement.textContent;
    expect(text).toContain('Time to water');
    expect(text).toContain('1 day overdue');
    button(f, 'Log watering').click();
    expect(store.log).toHaveBeenCalledWith('water');
  });

  it('a due note opens the note sheet instead of logging', () => {
    const f = render([reminder({ actionType: 'note' })]);
    button(f, 'Add note').click();
    expect(store.noteRequested()).toBe(true);
    expect(store.log).not.toHaveBeenCalled();
  });

  it('Snooze snoozes the reminder for a day and keeps the fresh copy', () => {
    const snoozed = reminder({ snoozedUntil: dayjs().add(1, 'day').toDate() });
    api.snooze.mockReturnValue(of(snoozed));
    const f = render([reminder()]);
    button(f, 'Snooze').click();
    f.detectChanges();
    expect(api.snooze).toHaveBeenCalledWith('r1', 24);
    expect(f.nativeElement.querySelector('[data-testid=next-care]')).toBeNull();
  });
});

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlantActionService } from '../../core/services/plant-action.service';
import { PlantEvent, PlantEventService } from '../../core/services/plant-event.service';
import { PlantService } from '../../core/services/plant.service';
import { ToastService } from '../../core/services/toast.service';
import { CalendarComponent } from './calendar.component';

const en = {
  calendar: {
    title: 'Plants calendar', today: 'Today', prevWeek: 'Previous week', nextWeek: 'Next week', filterAll: 'All',
    weekday: { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' },
    noEventsThisDay: 'No events', eventCount: '{{ n }} events', eventCount_one: '1 event',
    overdue: 'Overdue',
    done: 'Done', doneFor: 'Done for {{ name }}', upcomingTitle: 'Upcoming', upcomingSubtitle: 'Next 7 days',
    noUpcomingTitle: 'Nothing', noUpcomingBody: 'Nothing',
  },
  plantDetail: { action: { water: 'Water' }, logged: { water: 'Watered' } },
  common: { undo: 'Undo' },
};

const event = (over: Partial<PlantEvent> = {}): PlantEvent => ({
  id: 'reminder-r1-2026-12-01', plantId: 'p1', plantName: 'Tomatoes', plantType: 'TOMATO' as PlantEvent['plantType'],
  type: 'water', scheduledAt: dayjs('2026-12-01T23:00:00').toDate(), status: 'upcoming', note: null, ...over,
});

describe('CalendarComponent', () => {
  const remove = vi.fn(() => of(true));
  const log = vi.fn(() => of({ id: 'a1' }));

  const create = () => {
    const f = TestBed.createComponent(CalendarComponent);
    f.detectChanges();
    return f;
  };
  const text = (f: { nativeElement: HTMLElement }, sel: string) => f.nativeElement.querySelector(sel)?.textContent ?? '';

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T10:00:00'));
    log.mockClear();
    remove.mockClear();
    await TestBed.configureTestingModule({
      imports: [CalendarComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [
        provideRouter([]),
        { provide: PlantEventService, useValue: { list: () => of([event()]) } },
        { provide: PlantService, useValue: {
          plants: signal([]), archivedPlants: signal([]), getTypeLabel: () => 'Tomato', cropLabel: () => 'Tomato',
        } },
        { provide: PlantActionService, useValue: { log, remove } },
        { provide: ToastService, useValue: { error: vi.fn() } },
      ],
    }).compileComponents();
  });

  afterEach(() => vi.useRealTimers());

  it('header shows the month of the selected day, not the week start', () => {
    const f = create();
    // Week starts Mon 30 Nov, but today (selected) is 1 Dec.
    expect(text(f, 'h1 + p')).toBe('December 2026');
    f.componentInstance.selectDay(dayjs('2026-11-30').toDate());
    f.detectChanges();
    expect(text(f, 'h1 + p')).toBe('November 2026');
  });

  it('a due row offers the action as a button; after it, the row reads done and the undo bar sits in the row flow', () => {
    const f = create();
    const row = () => f.nativeElement.querySelector('[data-testid="cal-row-reminder-r1-2026-12-01"]') as HTMLElement;
    const status = () => row().querySelector('[data-testid="cal-row-status"]')!.textContent!.replace(/\s+/g, ' ').trim();
    expect(status()).toBe('Water · 23:00');
    expect(row().querySelector('button')!.textContent).toContain('Water');

    f.componentInstance.markDone(event());
    f.detectChanges();

    expect(status()).toBe('✓ Watered 23:00');
    const bar = row().querySelector('[data-testid="cal-undo-bar"]') as HTMLElement;
    expect(bar.textContent).toContain('Watered');
    expect(bar.textContent).toContain('Undo');
    expect(bar.className).not.toMatch(/\b(absolute|fixed)\b/);
    expect(bar.classList.contains('basis-full')).toBe(true);
    expect(row().querySelector('button[aria-busy]')).toBeNull();
  });

  it('undo brings the due row back', () => {
    const f = create();
    f.componentInstance.markDone(event());
    f.detectChanges();
    f.componentInstance.undo();
    f.detectChanges();
    const row = f.nativeElement.querySelector('[data-testid="cal-row-reminder-r1-2026-12-01"]') as HTMLElement;
    expect(remove).toHaveBeenCalledWith('a1');
    expect(row.querySelector('[data-testid="cal-row-status"]')!.textContent).not.toContain('Watered');
    expect(row.querySelector('[data-testid="cal-undo-bar"]')).toBeNull();
  });

  it('a reminder from an earlier day reads Overdue; one earlier today shows its time', () => {
    TestBed.overrideProvider(PlantEventService, { useValue: { list: () => of([
      event({ id: 'today', scheduledAt: dayjs('2026-12-01T08:00:00').toDate() }),
      event({ id: 'yesterday', scheduledAt: dayjs('2026-11-30T08:00:00').toDate() }),
    ]) } });
    const f = create();
    expect(text(f, '[data-testid="cal-row-today"] [data-testid="cal-row-status"]')).toContain('Water · 08:00');
    f.componentInstance.selectDay(dayjs('2026-11-30').toDate());
    f.detectChanges();
    expect(text(f, '[data-testid="cal-row-yesterday"] [data-testid="cal-row-status"]')).toContain('Overdue');
  });
});

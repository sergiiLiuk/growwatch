import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Plant, PlantService } from '../../core/services/plant.service';
import { PlaceService, Greenhouse } from '../../core/services/place.service';
import { PlantReminder, ReminderService } from '../../core/services/reminder.service';
import { UserSettingsService } from '../../core/services/user-settings.service';
import { PlantActionService } from '../../core/services/plant-action.service';
import { ToastService } from '../../core/services/toast.service';
import { PlantsComponent } from './plants.component';

const en = {
  home: {
    reminderWater: 'Water', reminderFertilize: 'Fertilize', reminderNote: 'Note',
    plantStatusOverdue: '{{ action }} overdue', plantStatusToday: '{{ action }} today', plantStatusTomorrow: '{{ action }} tomorrow',
    setReminderLater: 'Not now',
  },
  places: {
    bedDueToday: '{{ n }} due today', bedDueTodayOne: '1 due today', bedOverdue: '{{ n }} overdue',
    nudgeTitle: 'Where do your plants grow?', nudgeBody: 'B', nudgeAdd: 'Add beds', organizeHint: 'Group your plants by bed',
    notPlacedYet: 'Not placed yet',
  },
};

const plant = (id: string, bedId: string | null = null) =>
  ({ id, name: 'P' + id, type: 'TOMATO', count: 1, plantedDate: new Date('2026-11-01'), bedId, createdAt: null }) as unknown as Plant;
const reminder = (id: string, plantId: string, nextDueAt: string): PlantReminder => ({
  id, plantId, actionType: 'water', intervalDays: 2, notifyTime: null, nextDueAt: new Date(nextDueAt),
  snoozedUntil: null, enabled: true, once: false,
});

const plants = signal<Plant[]>([]);
const greenhouses = signal<Greenhouse[]>([]);
const reminders = signal<PlantReminder[]>([]);
const dismissed = signal(false);
const dismissBedsNudge = vi.fn(async () => { dismissed.set(true); return true; });

describe('PlantsComponent', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-05T10:00:00'));
    plants.set([]); greenhouses.set([]); reminders.set([]); dismissed.set(false);
    await TestBed.configureTestingModule({
      imports: [PlantsComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [
        provideRouter([]),
        { provide: PlantService, useValue: {
          plants, plantsLoading: signal(false), plantsError: signal(false), plantsErrorReport: signal(null),
          reload: vi.fn(), getTypeLabel: () => 'Tomato', typeGroups: () => [], pluralLabel: () => 'Tomatoes',
        } },
        { provide: PlaceService, useValue: {
          greenhouses, loaded: signal(true), load: vi.fn(), bedLabel: () => null,
          beds: computed(() => greenhouses().flatMap(g => g.beds.map(b => ({ ...b, greenhouseId: g.id, greenhouseName: g.name })))),
        } },
        { provide: ReminderService, useValue: { list: () => of(reminders()) } },
        { provide: UserSettingsService, useValue: { loaded: signal(true), bedsNudgeDismissed: dismissed, dismissBedsNudge } },
        { provide: PlantActionService, useValue: {} },
        { provide: ToastService, useValue: { error: vi.fn(), success: vi.fn() } },
      ],
    }).compileComponents();
  });

  afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

  const render = () => {
    const f = TestBed.createComponent(PlantsComponent);
    f.detectChanges();
    return f;
  };

  it("shows what's due on each bed and on each plant card", () => {
    greenhouses.set([{ id: 'g1', name: 'GH', order: 0, beds: [{ id: 'b1', name: 'Left', order: 0 }, { id: 'b2', name: 'Right', order: 1 }] }] as unknown as Greenhouse[]);
    plants.set([plant('1', 'b1'), plant('2', 'b1'), plant('3', 'b2')]);
    reminders.set([reminder('r1', '1', '2026-12-05T08:00:00'), reminder('r2', '2', '2026-12-03T08:00:00'), reminder('r3', '3', '2026-12-09T08:00:00')]);
    const el = render().nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid=bed-due-b1]')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('1 due today · 1 overdue');
    expect(el.querySelector('[data-testid=bed-due-b2]')).toBeNull();
    expect(el.querySelector('[data-testid=plant-status-1]')!.textContent).toContain('Water today');
    expect(el.querySelector('[data-testid=plant-status-2]')!.textContent).toContain('Water overdue');
    expect(el.querySelector('[data-testid=plant-status-3]')).toBeNull();
  });

  it('shows the header Add button only once there are plants (the empty state has its own)', () => {
    const f = render();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid=plants-actions]')).toBeNull();
    plants.set([plant('1')]);
    f.detectChanges();
    expect(el.querySelector('[data-testid=plants-actions]')).not.toBeNull();
  });

  it('suggests beds from the first planting while there are no beds, and Not now hides it', () => {
    const f = render();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid=beds-nudge]')).toBeNull();
    plants.set([plant('1')]);
    f.detectChanges();
    const card = el.querySelector('[data-testid=beds-nudge]')!;
    expect(card).not.toBeNull();
    (Array.from(card.querySelectorAll('button')).find(b => b.textContent!.includes('Not now')) as HTMLButtonElement).click();
    f.detectChanges();
    expect(dismissBedsNudge).toHaveBeenCalled();
    expect(el.querySelector('[data-testid=beds-nudge]')).toBeNull();
    expect(el.textContent).toContain('Group your plants by bed');
  });
});

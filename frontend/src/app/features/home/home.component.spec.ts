import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import dayjs from 'dayjs';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../core/services/auth.service';
import { PlantActionService } from '../../core/services/plant-action.service';
import { PlantService, Plant } from '../../core/services/plant.service';
import { PlantReminder, ReminderService } from '../../core/services/reminder.service';
import { UserSettingsService } from '../../core/services/user-settings.service';
import { WeatherService } from '../../core/services/weather.service';
import { FeedbackService } from '../../core/services/feedback.service';
import { SowingService } from '../../core/services/sowing.service';
import { PushService } from '../../core/services/push.service';
import { InstallService } from '../../core/services/install.service';
import { HomeComponent } from './home.component';

const en = {
  home: {
    greeting: { morning: 'Good morning' }, subtitle: 'Sub', allCaughtUp: 'All caught up', allCaughtUpBody: 'Nothing due',
    needsAttention: 'Needs attention', today: 'Today list', reminderWater: 'Water', reminderDueToday: 'Today', reminderOverdue: '{{ n }}d overdue',
    reminderMore: '+{{ n }}', nextWater: 'Next: water {{ name }} on {{ day }}.',
    nextWaterToday: 'Next: water {{ name }} today at {{ time }}.', needsAttentionBody: 'Due', dayN: 'Day {{ n }}',
    tasksToday: '{{ n }} tasks today', tasksTodayOne: '1 task today', overdueCount: '{{ n }} overdue',
    plantStatusOverdue: '{{ action }} overdue', plantStatusToday: '{{ action }} today', plantStatusTomorrow: '{{ action }} tomorrow',
  },
  nav: { plants: 'Plants' },
  plantDetail: { logged: { water: 'Watered' } },
  common: { undo: 'Undo' },
  calendar: { doneFor: '{{ name }}: mark as done' },
  feedback: { ask: { title: 'GrowWatch is new.', body: 'B', tellUs: 'Tell us', allGood: 'All good' } },
};

const plant = { id: 'p1', name: 'Tomatoes', type: 'TOMATO', plantedDate: new Date('2026-11-01'), createdAt: null } as unknown as Plant;
const reminder = (nextDueAt: Date): PlantReminder => ({
  id: 'r1', plantId: 'p1', actionType: 'water', intervalDays: 3, notifyTime: null, nextDueAt, snoozedUntil: null, enabled: true, once: false,
});

const askDue = signal(false);
const nudge = signal<Date | null>(null);
const caughtUpHidden = signal<Date | null>(null);
const forecast = signal<unknown[] | null>(null);
const alertsOn = signal(false);
const hideCaughtUp = vi.fn(async (until: Date) => { caughtUpHidden.set(until); return true; });
const plants = signal<Plant[]>([plant]);
const actions = { listAll: () => of([]), getDailyBriefing: () => of(null), log: vi.fn(), remove: vi.fn() };

describe('HomeComponent needs attention', () => {
  const render = (r: PlantReminder) => {
    TestBed.overrideProvider(ReminderService, { useValue: { list: () => of([r]) } });
    const f = TestBed.createComponent(HomeComponent);
    f.detectChanges();
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  };

  beforeEach(async () => {
    askDue.set(false);
    nudge.set(null);
    caughtUpHidden.set(null);
    forecast.set(null);
    alertsOn.set(false);
    plants.set([plant]);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T10:00:00'));
    await TestBed.configureTestingModule({
      imports: [HomeComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [
        provideRouter([]),
        { provide: PlantService, useValue: {
          plants, plantsLoading: signal(false), plantsError: signal(false), reload: vi.fn(),
        } },
        { provide: WeatherService, useValue: {
          locationMissing: signal(false), weather: signal(null), loading: signal(false), forecast,
          fetchWeather: vi.fn(), fetchForecast: vi.fn(),
        } },
        { provide: UserSettingsService, useValue: {
          loaded: signal(true), name: signal(''), effectiveAlertsEnabled: alertsOn,
          effectiveFrostThreshold: signal(2), effectiveHeatThreshold: signal(32), effectiveWindThreshold: signal(14), reminderNudgeSnoozedUntil: nudge,
          caughtUpHiddenUntil: caughtUpHidden, hideCaughtUp,
        } },
        { provide: PlantActionService, useValue: actions },
        { provide: SowingService, useValue: { settings: signal(null), setup: signal('unheated'), load: vi.fn(async () => {}) } },
        { provide: FeedbackService, useValue: { earlyAccess: true, askDue, loadAskDue: vi.fn(async () => {}), markAsked: vi.fn(), open: vi.fn() } },
        { provide: AuthService, useValue: { user: signal({ emailVerified: true }), hasFeature: () => false } },
        { provide: PushService, useValue: { enabled: signal(true), known: signal(true), isSupported: () => true, subscribe: vi.fn() } },
        { provide: InstallService, useValue: { mode: signal(null) } },
      ],
    }).compileComponents();
  });

  afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

  it('shows one tip at a time: notifications before the confirm-email banner', () => {
    TestBed.overrideProvider(PushService, { useValue: { enabled: signal(false), known: signal(true), isSupported: () => true, subscribe: vi.fn() } });
    TestBed.overrideProvider(AuthService, { useValue: { user: signal({ emailVerified: false, email: 'a@test.dk' }), hasFeature: () => false } });
    const el = render(reminder(dayjs('2026-12-03T08:00:00').toDate()));
    expect(el.querySelector('[data-testid=home-push-nudge]')).not.toBeNull();
    expect(el.textContent).not.toContain('home.verifyEmailHintAddress');
  });

  it('shows the confirm-email banner once this phone gets notifications', () => {
    TestBed.overrideProvider(AuthService, { useValue: { user: signal({ emailVerified: false, email: 'a@test.dk' }), hasFeature: () => false } });
    const el = render(reminder(dayjs('2026-12-03T08:00:00').toDate()));
    expect(el.querySelector('[data-testid=home-push-nudge]')).toBeNull();
    expect(el.textContent).toContain('home.verifyEmailHintAddress');
  });

  it('a reminder due later today is not in Needs attention and shows as today at its time', () => {
    const el = render(reminder(dayjs('2026-12-01T23:00:00').toDate()));
    expect(el.textContent).not.toContain('Today list');
    expect(el.textContent).toContain('All caught up');
    expect(el.textContent).toContain('Next: water Tomatoes today at 23:00.');
  });

  it('✕ hides All caught up until the reminder it names', () => {
    const due = dayjs('2026-12-03T08:00:00').toDate();
    TestBed.overrideProvider(ReminderService, { useValue: { list: () => of([reminder(due)]) } });
    const f = TestBed.createComponent(HomeComponent);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    (el.querySelector('[data-testid=home-caught-up-hide] button') as HTMLButtonElement).click();
    f.detectChanges();
    expect(hideCaughtUp).toHaveBeenCalledWith(due);
    expect(el.querySelector('[data-testid=home-caught-up]')).toBeNull();
  });

  it("shows today's warnings inside the weather card", () => {
    forecast.set([{ date: '2026-12-01', weatherCode: 3, conditionKey: 'w', conditionIcon: '☁️', tempMin: -1, tempMax: 2, windMax: 5 }]);
    alertsOn.set(true);
    const el = render(reminder(dayjs('2026-12-01T23:00:00').toDate()));
    const card = el.querySelector('[data-testid=home-weather]')!;
    expect(card.querySelector('[data-testid=home-warning-frost]')).not.toBeNull();
    expect(el.querySelectorAll('[data-testid^=home-warning-]').length).toBe(1);
  });

  it('shows the weather right under the greeting, above the status card', () => {
    const el = render(reminder(dayjs('2026-12-01T23:00:00').toDate()));
    const weather = el.querySelector('[data-testid=home-weather]')!;
    const status = el.querySelector('[data-testid=home-caught-up]')!;
    expect(weather.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('a reminder overdue from yesterday is in Needs attention', () => {
    const el = render(reminder(dayjs('2026-11-30T18:00:00').toDate()));
    expect(el.textContent).toContain('Today list');
    expect(el.textContent).toContain('1d overdue');
  });

  it('a reminder snoozed until later today is not in Needs attention', () => {
    const el = render({ ...reminder(dayjs('2026-12-01T08:00:00').toDate()), snoozedUntil: dayjs('2026-12-01T15:00:00').toDate() });
    expect(el.textContent).not.toContain('Today list');
  });

  it('a reminder whose time has passed is in Needs attention', () => {
    const el = render(reminder(dayjs('2026-12-01T09:00:00').toDate()));
    expect(el.textContent).toContain('Today list');
    expect(el.textContent).not.toContain('All caught up');
  });

  it('summarises today in the header and shows the plant status', () => {
    const el = render(reminder(dayjs('2026-11-30T18:00:00').toDate()));
    expect(el.querySelector('[data-testid=home-summary]')!.textContent).toContain('1 task today · 1 overdue');
    expect(el.querySelector('[data-testid=plant-status-p1]')!.textContent).toContain('Water overdue');
  });

  it('a reminder due tomorrow shows as the plant status, with no task row', () => {
    const el = render(reminder(dayjs('2026-12-02T08:00:00').toDate()));
    expect(el.querySelector('[data-testid=home-task-r1]')).toBeNull();
    expect(el.querySelector('[data-testid=plant-status-p1]')!.textContent).toContain('Water tomorrow');
  });

  it('shows the feedback card when due and caught up', () => {
    askDue.set(true);
    const el = render(reminder(dayjs('2026-12-01T23:00:00').toDate()));
    expect(el.querySelector('[data-testid=feedback-ask]')).not.toBeNull();
  });

  it('does not show the feedback card together with the set-a-reminder card', () => {
    askDue.set(true);
    const off = { ...reminder(dayjs('2026-12-03T09:00:00').toDate()), enabled: false };
    expect(render(off).querySelector('[data-testid=feedback-ask]')).toBeNull();
  });

  it('shows the feedback card after Not now on the set-a-reminder card', () => {
    askDue.set(true);
    nudge.set(dayjs().add(14, 'day').toDate());
    const off = { ...reminder(dayjs('2026-12-03T09:00:00').toDate()), enabled: false };
    expect(render(off).querySelector('[data-testid=feedback-ask]')).not.toBeNull();
  });

  it('does not show the feedback card on the first-planting card', () => {
    askDue.set(true);
    plants.set([]);
    const el = render(reminder(dayjs('2026-12-01T23:00:00').toDate()));
    expect(el.querySelector('[data-testid=feedback-ask]')).toBeNull();
  });

  it('Done logs the care, shows Undo, and Undo removes the entry', () => {
    actions.log.mockReturnValue(of({ id: 'a1', plantId: 'p1', type: 'water', note: null, createdAt: new Date() }));
    actions.remove.mockReturnValue(of(true));
    TestBed.overrideProvider(ReminderService, { useValue: { list: () => of([reminder(dayjs('2026-11-30T18:00:00').toDate())]) } });
    const f = TestBed.createComponent(HomeComponent);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    (el.querySelector('[aria-label="Water Tomatoes: mark as done"]') as HTMLButtonElement).click();
    f.detectChanges();
    expect(actions.log).toHaveBeenCalledWith('p1', 'water');
    expect(el.querySelector('[data-testid=home-task-r1]')!.textContent).toContain('Watered');
    (el.querySelector('#home-undo') as HTMLButtonElement).click();
    f.detectChanges();
    expect(actions.remove).toHaveBeenCalledWith('a1');
  });
});

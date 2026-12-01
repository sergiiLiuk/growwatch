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
import { HomeComponent } from './home.component';

const en = {
  home: {
    greeting: { morning: 'Good morning' }, subtitle: 'Sub', allCaughtUp: 'All caught up', allCaughtUpBody: 'Nothing due',
    needsAttention: 'Needs attention', reminderWater: 'Water', reminderDueToday: 'Today', reminderOverdue: '{{ n }}d overdue',
    reminderMore: '+{{ n }}', nextWater: 'Next: water {{ name }} on {{ day }}.',
    nextWaterToday: 'Next: water {{ name }} today at {{ time }}.', needsAttentionBody: 'Due', dayN: 'Day {{ n }}',
  },
  nav: { plants: 'Plants' },
};

const plant = { id: 'p1', name: 'Tomatoes', type: 'TOMATO', plantedDate: new Date('2026-11-01'), createdAt: null } as unknown as Plant;
const reminder = (nextDueAt: Date): PlantReminder => ({
  id: 'r1', plantId: 'p1', actionType: 'water', intervalDays: 3, notifyTime: null, nextDueAt, snoozedUntil: null, enabled: true, once: false,
});

describe('HomeComponent needs attention', () => {
  const render = (r: PlantReminder) => {
    TestBed.overrideProvider(ReminderService, { useValue: { list: () => of([r]) } });
    const f = TestBed.createComponent(HomeComponent);
    f.detectChanges();
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  };

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T10:00:00'));
    await TestBed.configureTestingModule({
      imports: [HomeComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [
        provideRouter([]),
        { provide: PlantService, useValue: {
          plants: signal([plant]), plantsLoading: signal(false), plantsError: signal(false), reload: vi.fn(),
        } },
        { provide: WeatherService, useValue: {
          locationMissing: signal(false), weather: signal(null), loading: signal(false), forecast: signal(null),
          fetchWeather: vi.fn(), fetchForecast: vi.fn(),
        } },
        { provide: UserSettingsService, useValue: {
          loaded: signal(true), name: signal(''), effectiveAlertsEnabled: signal(false), reminderNudgeSnoozedUntil: signal(null),
        } },
        { provide: PlantActionService, useValue: { listAll: () => of([]), getDailyBriefing: () => of(null) } },
        { provide: AuthService, useValue: { user: signal({ emailVerified: true }), hasFeature: () => false } },
      ],
    }).compileComponents();
  });

  afterEach(() => vi.useRealTimers());

  it('a reminder due later today is not in Needs attention and shows as today at its time', () => {
    const el = render(reminder(dayjs('2026-12-01T23:00:00').toDate()));
    expect(el.textContent).not.toContain('Needs attention');
    expect(el.textContent).toContain('All caught up');
    expect(el.textContent).toContain('Next: water Tomatoes today at 23:00.');
  });

  it('a reminder overdue from yesterday is in Needs attention', () => {
    const el = render(reminder(dayjs('2026-11-30T18:00:00').toDate()));
    expect(el.textContent).toContain('Needs attention');
    expect(el.textContent).toContain('1d overdue');
  });

  it('a reminder snoozed until later today is not in Needs attention', () => {
    const el = render({ ...reminder(dayjs('2026-12-01T08:00:00').toDate()), snoozedUntil: dayjs('2026-12-01T15:00:00').toDate() });
    expect(el.textContent).not.toContain('Needs attention');
  });

  it('a reminder whose time has passed is in Needs attention', () => {
    const el = render(reminder(dayjs('2026-12-01T09:00:00').toDate()));
    expect(el.textContent).toContain('Needs attention');
    expect(el.textContent).not.toContain('All caught up');
  });
});

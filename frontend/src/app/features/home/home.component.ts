import { Component, OnInit, OnDestroy, signal, computed, inject, effect, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PullToRefreshDirective } from '../../shared/directives/pull-to-refresh.directive';
import { PlantService, Plant } from '../../core/services/plant.service';
import { getSeasonInfo } from '../../core/utils/season';
import { calculateStreak } from '../../core/utils/streak';
import { WeatherService } from '../../core/services/weather.service';
import { UserSettingsService } from '../../core/services/user-settings.service';
import { PlantActionService, DailyBriefing } from '../../core/services/plant-action.service';
import { ReminderService, PlantReminder, ReminderActionType } from '../../core/services/reminder.service';
import { analyzeForecast } from '../../core/utils/weather-risk';
import dayjs from 'dayjs';
import { AuthService } from '../../core/services/auth.service';
import { daysAgo } from '../../core/utils/time';
import { IconComponent } from '../../shared/components/atoms/icon.component';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LoadErrorComponent } from '../../shared/components/atoms/load-error.component';
import { LoadingComponent } from '../../shared/components/atoms/loading.component';

import { PLANT_TYPE_STYLE } from '../../core/constants/plant-styles';
import { homeNextStep, formatReminderDay } from '../../core/utils/planting';
import { pluralKey } from '../../core/utils/plural';

@Component({
  selector: 'app-home',
  imports: [LoadingComponent, RouterLink, IconComponent, PullToRefreshDirective, TranslocoDirective, LoadErrorComponent],
  template: `
    <div class="gw-page" gwPullToRefresh (gwPullRefresh)="reload()" *transloco="let t">

      <!-- Header -->
      <div class="flex items-start justify-between mb-5">
        <div class="flex-1 min-w-0">
          <h1 class="text-page font-semibold text-gw-text flex items-center gap-2">
            @if (greetingName()) {
              {{ t(greetingKey()) }}, {{ greetingName() }}!
            } @else {
              {{ t(greetingKey()) }}!
            }
            <span>🌿</span>
          </h1>
          <p class="font-body text-gw-muted mt-1">{{ t('home.subtitle') }}</p>
        </div>
      </div>

      <!-- Verify-email banner -->
      @if (!emailVerified()) {
        <div class="mb-5 rounded-xl bg-gw-amber-light px-3 py-2 flex items-center gap-3 shadow-gw-sm">
          <span class="font-caption text-gw-amber-dark flex-1 min-w-0 break-words">
            @if (resentVerification()) { {{ t('home.verifyEmailResent') }} }
            @else { {{ t('home.verifyEmailHintAddress', { email: auth.user()?.email ?? '' }) }} }
          </span>
          @if (!resentVerification()) {
            <button type="button" (click)="resendVerification()" [disabled]="resendingVerification()"
                    class="btn-text text-gw-amber-dark">
              {{ resendingVerification() ? t('home.verifyEmailSending') : t('home.verifyEmailResend') }}
            </button>
          }
        </div>
      }

      @if (weatherService.locationMissing()) {
        <div class="bg-white shadow-gw-sm rounded-2xl p-4 mb-4">
          <p class="font-h2 text-gw-text"><span aria-hidden="true">📍</span> {{ t('home.locationMissingTitle') }}</p>
          <p class="font-body text-gw-muted mt-1">{{ t('home.locationMissingBody') }}</p>
          @if (locationError(); as err) {
            <p class="text-small text-gw-red-dark mt-2" role="alert">{{ err === 'denied' ? t('settings.locationDenied') : t('settings.locationUnavailable') }}</p>
          }
          <div class="flex flex-wrap gap-2 mt-3">
            <button type="button" (click)="useMyLocation()" [disabled]="locating()"
                    class="btn-primary">
              {{ locating() ? t('settings.locating') : t('settings.useMyLocation') }}
            </button>
            <a routerLink="/settings"
               class="btn-secondary">
              {{ t('home.chooseCity') }}
            </a>
          </div>
        </div>
      } @else {
      <!-- Weather card — tap to open the forecast -->
      <a [routerLink]="weatherTarget()" class="block bg-white shadow-gw-sm rounded-2xl p-4 mb-2 hover:shadow-gw-md transition-shadow"
         [class.cursor-pointer]="weatherTarget() !== null">
        @if (weather(); as w) {
          <!-- Top row: condition + temp + location -->
          <div class="flex items-center gap-3 mb-3">
            <span class="text-4xl leading-none shrink-0">{{ w.conditionIcon }}</span>
            <div class="flex-1 min-w-0">
              <div class="flex items-baseline gap-2">
                <span class="font-display-md text-gw-text leading-none">{{ w.temperature }}°C</span>
                <span class="font-caption text-gw-muted truncate">{{ t(w.conditionKey) }}</span>
              </div>
              <div class="text-caption text-gw-blue mt-1 flex items-center gap-1">
                <span>📍</span><span class="truncate">{{ w.city || t('settings.yourLocation') }}</span>
              </div>
            </div>
            @if (weatherTarget()) {
              <span class="text-gw-muted shrink-0">›</span>
            }
          </div>
          <!-- Bottom row: 3 stats with a hairline above -->
          <div class="grid grid-cols-3 gap-2 pt-3 border-t border-gw-border text-center">
            <div>
              <div class="font-h2 text-gw-text tabular-nums">{{ rainLabel(w.rainToday) }} <span class="text-caption text-gw-muted">mm</span></div>
              <div class="text-caption text-gw-muted mt-0.5 flex items-center justify-center gap-1"><span>🌧️</span>{{ t('home.rainToday') }}</div>
            </div>
            <div class="border-l border-gw-border">
              <div class="font-h2 text-gw-text tabular-nums">{{ w.tonightLow ?? '–' }}<span class="text-caption text-gw-muted">°C</span></div>
              <div class="text-caption text-gw-muted mt-0.5 flex items-center justify-center gap-1"><span>🌙</span>{{ t('home.tonightLow') }}</div>
            </div>
            <div class="border-l border-gw-border">
              <div class="font-h2 text-gw-text tabular-nums">{{ w.windSpeed }} <span class="text-caption text-gw-muted">m/s</span></div>
              <div class="text-caption text-gw-muted mt-0.5 flex items-center justify-center gap-1"><span>🌬️</span>{{ t('home.wind') }}</div>
            </div>
          </div>
        } @else {
          @if (weatherService.loading() || !userSettings.loaded()) {
            <app-loading label="home.loadingWeather" />
          } @else {
            <p class="font-body text-gw-muted text-center py-2">{{ t('home.weatherUnavailable') }}</p>
          }
        }
      </a>

      @if (weatherAgoLabel()) {
        <p class="text-center text-caption text-gw-muted mb-4">{{ weatherAgoLabel() }}</p>
      } @else {
        <div class="mb-4"></div>
      }
      }

      <!-- Weather warnings for today -->
      @if (weatherWarnings().length > 0) {
        <div class="mb-5 flex flex-col gap-2">
          @for (w of weatherWarnings(); track w.id) {
            <a routerLink="/forecast"
               class="rounded-2xl p-4 flex gap-3 shadow-gw-sm hover:shadow-gw-md transition-shadow"
               [class.bg-gw-red-light]="w.severe"
               [class.bg-gw-amber-light]="!w.severe">
              <span class="text-title leading-none shrink-0">⚠️</span>
              <div class="flex-1 min-w-0">
                <div class="font-h2" [class.text-gw-red-dark]="w.severe" [class.text-gw-amber-dark]="!w.severe">{{ w.title }}</div>
                <p class="font-body mt-0.5" [class.text-gw-red-dark]="w.severe" [class.text-gw-amber-dark]="!w.severe">{{ w.message }}</p>
              </div>
            </a>
          }
        </div>
      }

      <!-- Status: first planting / first reminder / caught up / needs attention -->
      @if (plantsError() && plants().length === 0) {
        <app-load-error (retry)="reload()" />
      } @else if (step().kind === 'noPlantings') {
        <div class="bg-white shadow-gw-sm rounded-2xl p-5 mb-5 flex items-start gap-4 border border-gw-green">
          <div class="w-10 h-10 rounded-full bg-gw-green-light flex items-center justify-center shrink-0">
            <app-icon name="plants" class="w-5 h-5 text-gw-green-dark" />
          </div>
          <div class="flex-1 min-w-0">
            <p class="font-h2 text-gw-green-dark">{{ t('home.firstPlantingTitle') }}</p>
            <p class="font-body text-gw-muted mt-1">{{ t('home.firstPlantingBody') }}</p>
            <a routerLink="/plants/new"
               class="btn-primary mt-3">
              {{ t('home.firstPlantingButton') }}
            </a>
          </div>
        </div>
      } @else if (reminderPlant(); as rp) {
        <div class="bg-white shadow-gw-sm rounded-2xl p-5 mb-5 flex items-start gap-4 border border-gw-green">
          <div class="w-10 h-10 rounded-full bg-gw-green-light flex items-center justify-center shrink-0 text-title" aria-hidden="true">💧</div>
          <div class="flex-1 min-w-0">
            <p class="font-h2 text-gw-green-dark">{{ t('home.setReminderTitle') }}</p>
            <p class="font-body text-gw-muted mt-1">{{ t('home.setReminderBody', { name: rp.name }) }}</p>
            <div class="flex flex-wrap items-center gap-2 mt-3">
              <a [routerLink]="['/plants', rp.id]" class="btn-primary">
                {{ t('home.setReminderButton') }}
              </a>
              <button type="button" class="btn-text" (click)="userSettings.snoozeReminderNudge()">
                {{ t('home.setReminderLater') }}
              </button>
            </div>
          </div>
        </div>
      } @else if (step().kind === 'caughtUp' || step().kind === 'attention') {
        <div class="mb-5 rounded-2xl p-5 flex items-center gap-4 shadow-gw-sm"
             [class.bg-gw-green-light]="statusGood()"
             [class.bg-gw-amber-light]="!statusGood()">
          <div class="w-12 h-12 rounded-full bg-white shadow-gw-sm flex items-center justify-center font-display-md shrink-0"
               [class.text-gw-green-dark]="statusGood()"
               [class.text-gw-amber-dark]="!statusGood()">
            {{ statusGood() ? '✓' : '!' }}
          </div>
          <div class="flex-1 min-w-0">
            <div class="font-h1" [class.text-gw-green-dark]="statusGood()" [class.text-gw-amber-dark]="!statusGood()">
              {{ statusGood() ? t('home.allCaughtUp') : t('home.needsAttention') }}
            </div>
            @if (statusGood()) {
              <p class="font-body mt-1 text-gw-green-dark">{{ nextLabel() || t('home.allCaughtUpBody') }}</p>
            } @else if (dueItemsShown().length > 0) {
              <div class="mt-2 flex flex-col">
                @for (item of dueItemsShown(); track item.id) {
                  <a [routerLink]="['/plants', item.plantId]"
                     class="group flex items-center gap-2 min-h-11 text-gw-amber-dark hover:opacity-80 transition-opacity">
                    <span class="text-lead leading-none shrink-0">{{ item.emoji }}</span>
                    <span class="font-caption font-medium shrink-0">{{ item.actionLabel }}</span>
                    <span class="font-caption opacity-60" aria-hidden="true">·</span>
                    <span class="font-caption truncate">{{ item.plantName }}</span>
                    <span class="ml-auto flex items-center gap-1.5 shrink-0">
                      <span class="font-caption text-caption px-1.5 py-0.5 rounded-md"
                            [class.bg-gw-amber-dark]="item.overdueDays > 0"
                            [class.text-white]="item.overdueDays > 0"
                            [class.border]="item.overdueDays === 0" [class.border-gw-amber-dark]="item.overdueDays === 0">{{ item.dueLabel }}</span>
                      <span class="opacity-50 group-hover:translate-x-0.5 transition-transform" aria-hidden="true">→</span>
                    </span>
                  </a>
                }
                @if (dueItemsOverflow() > 0) {
                  <span class="font-caption text-gw-amber-dark">{{ t('home.reminderMore', { n: dueItemsOverflow() }) }}</span>
                }
              </div>
            } @else {
              <p class="font-body mt-1 text-gw-amber-dark">{{ t(pluralKey('home.needsAttentionBody', dueCount()), { n: dueCount() }) }}</p>
            }
          </div>
          <span class="hidden sm:block text-5xl leading-none opacity-80 self-start">🏡</span>
        </div>
      }

      <!-- AI brief — accounts whose plan includes the ai feature -->
      @if (auth.hasFeature('ai') && briefing(); as b) {
        <div class="mb-5 rounded-2xl bg-gw-green-light p-4 shadow-gw-sm">
          <div class="flex items-center justify-between mb-1.5">
            <div class="flex items-center gap-2">
              <span>✨</span>
              <span class="font-caption font-semibold tracking-widest uppercase text-gw-green-dark/70">
                {{ b.cycle === 'morning' ? t('home.morningBrief') : t('home.eveningBrief') }}
              </span>
            </div>
            <span class="font-caption text-gw-green-dark/50 tabular-nums">{{ formatBriefingTime(b.generatedAt) }}</span>
          </div>
          <p class="font-body text-gw-green-dark leading-relaxed">{{ b.overview }}</p>
        </div>
      }

      <!-- Plants strip -->
      <div class="mb-5">
        <p class="font-caption font-semibold text-gw-muted uppercase tracking-widest mb-3">{{ t('nav.plants') }}</p>
        <div class="flex gap-3 overflow-x-auto pb-1 -mx-1 px-1" style="scrollbar-width:none">
          @for (plant of plants(); track plant.id) {
            <a [routerLink]="['/plants', plant.id]"
               class="relative flex-shrink-0 w-32 bg-white shadow-gw-sm rounded-2xl p-3 flex flex-col items-center gap-2 text-center hover:shadow-gw-md transition-shadow">
              <span class="absolute top-2 right-2 text-caption font-semibold text-gw-green-dark bg-gw-green-light/70 px-2 py-0.5 rounded-full leading-none">
                {{ t('season.weekShort', { n: plantSeason(plant).week }) }}
              </span>
              <span class="text-4xl leading-none mt-2">{{ plantEmoji(plant) }}</span>
              <span class="font-h2 text-gw-text truncate w-full">{{ plant.name }}</span>
              <span class="inline-flex items-center gap-1 text-caption text-gw-muted bg-gw-parchment rounded-full px-2 py-0.5">
                <span>📅</span>{{ t('home.dayN', { n: plantDays(plant) }) }}
              </span>
            </a>
          }
          <a routerLink="/plants/new"
             class="flex-shrink-0 w-32 bg-white rounded-2xl p-3 flex flex-col items-center justify-center gap-2 text-center hover:bg-gw-green-light/20 transition-colors"
             style="border: 1.5px dashed var(--color-gw-border)">
            <span class="font-display-md text-gw-green">+</span>
            <span class="font-caption text-gw-muted">{{ t('home.addPlant') }}</span>
          </a>
        </div>
      </div>

    </div>
  `,
})
export class HomeComponent implements OnInit, OnDestroy {
  private briefingRequested = false;

  constructor() {
    // Fetch the AI briefing once, as soon as the plan includes the ai feature (the server may confirm it after first paint).
    effect(() => {
      if (!this.auth.hasFeature('ai')) return;
      untracked(() => {
        if (this.briefingRequested) return;
        this.briefingRequested = true;
        this.plantActions.getDailyBriefing().subscribe({ next: b => this.briefing.set(b), error: () => {} });
      });
    });
  }

  readonly pluralKey = pluralKey;
  private plantService = inject(PlantService);
  weatherService = inject(WeatherService);
  readonly userSettings = inject(UserSettingsService);
  private plantActions = inject(PlantActionService);
  private reminderService = inject(ReminderService);
  private transloco = inject(TranslocoService);
  auth = inject(AuthService);

  /** Re-fetch plants, streak, weather and reminders. Wired to pull-to-refresh. */
  reload() {
    this.plantService.reload();
    this.plantActions.listAll(200).subscribe(list => this.streakDays.set(calculateStreak(list.map(a => a.createdAt))));
    this.fetchWeatherAndMarkTime();
    this.weatherService.fetchForecast();
    this.loadReminders();
  }

  private loadReminders() {
    this.reminderService.list().subscribe({
      next: list => this.allReminders.set(list),
      error: err => console.error('Failed to load reminders:', err),
    });
  }

  // Cross-plant care streak — refreshed on init; recomputed when actions change.
  streakDays = signal(0);

  // Email verification banner: visible only when the signed-in user hasn't verified.
  emailVerified = computed(() => this.auth.user()?.emailVerified ?? true);
  resendingVerification = signal(false);
  resentVerification = signal(false);

  async resendVerification() {
    if (this.resendingVerification()) return;
    this.resendingVerification.set(true);
    try {
      await this.auth.requestEmailVerification();
      this.resentVerification.set(true);
    } catch (err) {
      console.error('Resend verification failed:', err);
    } finally {
      this.resendingVerification.set(false);
    }
  }
  briefing = signal<DailyBriefing | null>(null);

  formatBriefingTime(d: Date): string {
    return dayjs(d).format('HH:mm');
  }
  rainLabel(mm: number | null): string {
    this.localeKey();
    return mm === null ? '–' : new Intl.NumberFormat(this.transloco.getActiveLang(), { maximumFractionDigits: 1 }).format(mm);
  }

  private localeKey = signal(this.transloco.getActiveLang());
  private weatherTimer?: ReturnType<typeof setInterval>;

  plants = this.plantService.plants;
  plantsLoading = this.plantService.plantsLoading;
  plantsError = this.plantService.plantsError;
  weather = this.weatherService.weather;

  /** Today's frost/heat/wind warnings from the forecast, respecting the user's thresholds and toggle. */
  weatherWarnings = computed(() => {
    this.localeKey();
    if (!this.userSettings.effectiveAlertsEnabled()) return [];
    const forecast = this.weatherService.forecast();
    if (!forecast || forecast.length === 0) return [];
    const today = analyzeForecast(forecast, {
      frost: this.userSettings.effectiveFrostThreshold(),
      heat: this.userSettings.effectiveHeatThreshold(),
      wind: this.userSettings.effectiveWindThreshold(),
    })[0];
    if (!today) return [];
    const t = (key: string, params?: Record<string, any>) => this.transloco.translate(key, params);
    return today.messages.map(m => ({
      id: `${today.date}-${m.type}`,
      severe: m.severity === 'severe',
      title: t(`forecast.alert.${m.type}Title`),
      message: t(m.bodyKey, m.bodyParams) + ' ' + t(m.actionKey),
    }));
  });

  // ── Plants ────────────────────────────────────────────────────────────────────

  plantSeason(plant: Plant) { return getSeasonInfo(plant.plantedDate, plant.type); }

  plantEmoji(plant: Plant): string {
    return PLANT_TYPE_STYLE[plant.type]?.emoji ?? '🌱';
  }

  plantDays(plant: Plant): number {
    return daysAgo(plant.plantedDate);
  }

  // ── Header helpers ────────────────────────────────────────────────────────────

  /** Translation key for the time-of-day greeting. Re-evaluates when `now` ticks. */
  greetingKey = computed(() => {
    const h = new Date(this.now()).getHours();
    if (h < 5) return 'home.greeting.night';
    if (h < 12) return 'home.greeting.morning';
    if (h < 18) return 'home.greeting.afternoon';
    return 'home.greeting.evening';
  });

  /** User's display name from settings (returns empty string when not set). */
  greetingName = computed(() => (this.userSettings.name() ?? '').trim());

  /** The weather card always opens the forecast page. */
  weatherTarget = computed(() => '/forecast');

  /** Wall-clock tick (every 30 s) used by greeting + weather-ago labels. */
  private now = signal(Date.now());
  private weatherFetchedAt = signal<number | null>(null);
  private nowTimer?: ReturnType<typeof setInterval>;

  /** "Updated N min ago" label for the weather card. */
  weatherAgoLabel = computed(() => {
    const fetched = this.weatherFetchedAt();
    if (!fetched) return '';
    const ms = this.now() - fetched;
    const minutes = Math.floor(ms / 60_000);
    if (minutes < 1) return this.transloco.translate('home.updatedJustNow');
    if (minutes < 60) return this.transloco.translate('home.updatedMinutesAgo', { n: minutes });
    const hours = Math.floor(minutes / 60);
    return this.transloco.translate('home.updatedHoursAgo', { n: hours });
  });

  // ── Greenhouse status (caught up vs. needs attention) ────────────────────────

  /** null until the reminder list has loaded; stays null if loading fails. */
  private allReminders = signal<PlantReminder[] | null>(null);

  private dueRemindersToday = computed(() => {
    // Needs attention only once the reminder's time has passed (a 23:00 reminder is not due at 10:00).
    const now = dayjs(this.now());
    // Archived plants keep their reminders; only count those of active plants.
    const active = new Set(this.plants().map(p => p.id));
    return (this.allReminders() ?? []).filter(r => {
      if (!active.has(r.plantId)) return false;
      if (!r.enabled) return false;
      const snoozedUntil = r.snoozedUntil ? dayjs(r.snoozedUntil) : null;
      if (snoozedUntil && snoozedUntil.isAfter(now)) return false;
      return !dayjs(r.nextDueAt).isAfter(now);
    });
  });

  dueCount = computed(() => this.dueRemindersToday().length);

  /** Resolved due reminders for the attention card: which plant + which action, linkable. */
  dueItems = computed(() => {
    this.localeKey();
    const byId = new Map(this.plants().map(p => [p.id, p]));
    const actionLabels: Record<ReminderActionType, string> = {
      water: this.transloco.translate('home.reminderWater'),
      fertilize: this.transloco.translate('home.reminderFertilize'),
      note: this.transloco.translate('home.reminderNote'),
    };
    const actionEmoji: Record<ReminderActionType, string> = { water: '💧', fertilize: '🌱', note: '📝' };
    const startOfToday = dayjs(this.now()).startOf('day');
    return this.dueRemindersToday()
      .map(r => {
        const plant = byId.get(r.plantId);
        if (!plant) return null;
        // Whole days the reminder has been overdue (0 = due today, not yet overdue).
        const overdueDays = Math.max(0, startOfToday.diff(dayjs(r.nextDueAt).startOf('day'), 'day'));
        return {
          id: r.id,
          plantId: r.plantId,
          plantName: plant.name,
          emoji: actionEmoji[r.actionType],
          actionLabel: actionLabels[r.actionType],
          overdueDays,
          dueLabel: overdueDays > 0
            ? this.transloco.translate('home.reminderOverdue', { n: overdueDays })
            : this.transloco.translate('home.reminderDueToday'),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      // Most overdue first.
      .sort((a, b) => b.overdueDays - a.overdueDays);
  });

  /** First few due items shown as rows; the rest are summarized with a "+N more" line. */
  dueItemsShown = computed(() => this.dueItems().slice(0, 3));
  dueItemsOverflow = computed(() => Math.max(0, this.dueItems().length - 3));

  /** Which status card to show; see homeNextStep. */
  step = computed(() => homeNextStep({
    plants: this.plants(),
    plantsLoading: this.plantsLoading(),
    plantsError: this.plantsError(),
    reminders: this.allReminders(),
    dueCount: this.dueCount(),
    nudgeSnoozedUntil: this.userSettings.reminderNudgeSnoozedUntil(),
    now: new Date(this.now()),
  }));

  statusGood = computed(() => this.step().kind === 'caughtUp');

  /** The planting the "Set a watering reminder" card points at. */
  reminderPlant = computed(() => {
    const s = this.step();
    return s.kind === 'noReminders' ? s.plant : null;
  });

  /** "Next: water Tomatoes on Saturday." for the caught-up card. */
  nextLabel = computed(() => {
    this.localeKey();
    this.now(); // keeps the weekday right after midnight
    const s = this.step();
    if (s.kind !== 'caughtUp' || !s.next) return '';
    const keys = { water: 'home.nextWater', fertilize: 'home.nextFertilize', note: 'home.nextNote' } as const;
    const now = dayjs(this.now());
    if (dayjs(s.next.dueAt).isSame(now, 'day')) {
      const todayKeys = { water: 'home.nextWaterToday', fertilize: 'home.nextFertilizeToday', note: 'home.nextNoteToday' } as const;
      return this.transloco.translate(todayKeys[s.next.actionType], {
        name: s.next.plantName,
        time: dayjs(s.next.dueAt).format('HH:mm'),
      });
    }
    return this.transloco.translate(keys[s.next.actionType], {
      name: s.next.plantName,
      day: formatReminderDay(s.next.dueAt, this.transloco.getActiveLang()),
    });
  });

  // ── Lifecycle ─────────────────────────────────────────────────────────────────

  ngOnInit() {
    this.transloco.langChanges$.subscribe(l => this.localeKey.set(l));
    this.fetchWeatherAndMarkTime();
    this.weatherService.fetchForecast();
    this.plantActions.listAll(200).subscribe(list => this.streakDays.set(calculateStreak(list.map(a => a.createdAt))));
    this.loadReminders();
    this.weatherTimer = setInterval(() => {
      this.fetchWeatherAndMarkTime();
      this.weatherService.fetchForecast();
    }, 30 * 60 * 1000);
    // Tick once a minute so the "updated N min ago" + greeting recompute over time
    this.nowTimer = setInterval(() => this.now.set(Date.now()), 60_000);
  }

  locating = signal(false);
  locationError = signal<'denied' | 'unavailable' | null>(null);

  async useMyLocation() {
    if (this.locating()) return;
    this.locating.set(true);
    this.locationError.set(null);
    try {
      const result = await this.weatherService.useDeviceLocation();
      if (result !== 'ok') this.locationError.set(result);
      else this.weatherFetchedAt.set(Date.now());
    } finally {
      this.locating.set(false);
    }
  }

  /** Trigger a weather fetch and stamp the time so the "Updated N min ago" label works. */
  private fetchWeatherAndMarkTime() {
    this.weatherService.fetchWeather();
    this.weatherFetchedAt.set(Date.now());
  }

  ngOnDestroy() {
    if (this.weatherTimer) clearInterval(this.weatherTimer);
    if (this.nowTimer) clearInterval(this.nowTimer);
  }
}

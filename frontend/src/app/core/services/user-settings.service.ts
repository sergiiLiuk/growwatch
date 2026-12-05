import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { ApolloClient, gql } from '@apollo/client/core';
import { TranslocoService } from '@jsverse/transloco';
import { GraphQLClientService } from './graphql-client.service';
import { ToastService, reportFor } from './toast.service';
import { AuthService } from './auth.service';
import { Locale, SUPPORTED_LOCALES, browserLocale, isLocale, rememberDeviceLocale, storedDeviceLocale } from '../utils/device-locale';

/**
 * Per-user preferences persisted in a dedicated UserSettings collection.
 * Loaded on app initializer; mutations write through to the backend.
 * `null` for any field = "use default".
 */
@Injectable({ providedIn: 'root' })
export class UserSettingsService {
  private auth = inject(AuthService);
  private transloco = inject(TranslocoService);
  private toast = inject(ToastService);
  private apolloClient: ApolloClient;

  // Keep in step with backend/src/weatherDefaults.ts (used by the evening weather push).
  readonly DEFAULT_FROST_THRESHOLD = 2;
  readonly DEFAULT_HEAT_THRESHOLD = 32;
  readonly DEFAULT_WIND_THRESHOLD = 14;  // m/s — roughly former 50 km/h
  readonly DEFAULT_MORNING_TIP_TIME = '07:00';
  readonly DEFAULT_EVENING_TIP_TIME = '20:00';
  readonly DEFAULT_SMART_TIPS_ENABLED = true;
  readonly DEFAULT_ALERTS_ENABLED = true;
  readonly SUPPORTED_LOCALES = SUPPORTED_LOCALES;

  name = signal<string | null>(null);
  frostThreshold = signal<number | null>(null);
  heatThreshold = signal<number | null>(null);
  windThreshold = signal<number | null>(null);
  alertsEnabled = signal<boolean | null>(null);
  locale = signal<string | null>(null);
  smartTipsEnabled = signal<boolean | null>(null);
  morningTipTime = signal<string | null>(null);
  eveningTipTime = signal<string | null>(null);
  timezone = signal<string | null>(null);
  /** True once the first settings load has finished (successfully or not). */
  loaded = signal(false);
  location = signal<{ lat: number; lng: number; city?: string | null } | null>(null);
  /** Home hides the set-a-reminder card until this time ("Not now"). */
  reminderNudgeSnoozedUntil = signal<Date | null>(null);
  /** Home hides the All caught up card until this time (✕ on the card). */
  caughtUpHiddenUntil = signal<Date | null>(null);
  /** True once "Not now" was tapped on the Plants beds card. */
  bedsNudgeDismissed = signal(false);
  /** The early-access strip is hidden until this time (✕ on the strip). */
  feedbackStripHiddenUntil = signal<Date | null>(null);

  effectiveFrostThreshold = computed(() => this.frostThreshold() ?? this.DEFAULT_FROST_THRESHOLD);
  effectiveHeatThreshold = computed(() => this.heatThreshold() ?? this.DEFAULT_HEAT_THRESHOLD);
  effectiveWindThreshold = computed(() => this.windThreshold() ?? this.DEFAULT_WIND_THRESHOLD);
  effectiveMorningTipTime = computed(() => this.morningTipTime() ?? this.DEFAULT_MORNING_TIP_TIME);
  effectiveEveningTipTime = computed(() => this.eveningTipTime() ?? this.DEFAULT_EVENING_TIP_TIME);
  effectiveSmartTipsEnabled = computed(() => this.smartTipsEnabled() ?? this.DEFAULT_SMART_TIPS_ENABLED);
  effectiveAlertsEnabled = computed(() => this.alertsEnabled() ?? this.DEFAULT_ALERTS_ENABLED);
  effectiveLocale = computed(() => {
    const stored = this.locale();
    if (stored && (this.SUPPORTED_LOCALES as readonly string[]).includes(stored)) return stored;
    return this.deviceLocale() ?? browserLocale();
  });

  /** The language chosen on this device; used while signed out and for accounts with none saved. */
  private deviceLocale = signal<Locale | null>(storedDeviceLocale());

  chooseDeviceLocale(locale: Locale): void {
    rememberDeviceLocale(locale);
    this.deviceLocale.set(locale);
  }

  constructor(gqlClient: GraphQLClientService) {
    this.apolloClient = gqlClient.client;

    effect(() => {
      if (this.auth.isAuthenticated()) {
        this.loadFromBackend();
      } else {
        this.loaded.set(false);
        this.name.set(null);
        this.frostThreshold.set(null);
        this.heatThreshold.set(null);
        this.windThreshold.set(null);
        this.smartTipsEnabled.set(null);
        this.morningTipTime.set(null);
        this.eveningTipTime.set(null);
        this.timezone.set(null);
        this.location.set(null);
        this.reminderNudgeSnoozedUntil.set(null);
        this.caughtUpHiddenUntil.set(null);
        this.bedsNudgeDismissed.set(false);
        this.feedbackStripHiddenUntil.set(null);
        this.alertsEnabled.set(null);
        this.locale.set(null);
      }
    });

    // Whenever the effective locale changes, switch the transloco active lang
    effect(() => {
      const lang = this.effectiveLocale();
      if (this.transloco.getActiveLang() !== lang) {
        this.transloco.setActiveLang(lang);
      }
    });
  }

  async loadFromBackend(): Promise<void> {
    try {
      const result = await this.apolloClient.query<{
        myUserSettings: {
          name: string | null;
          frostThreshold: number | null;
          heatThreshold: number | null;
          windThreshold: number | null;
          alertsEnabled: boolean | null;
          locale: string | null;
          smartTipsEnabled: boolean | null;
          morningTipTime: string | null;
          eveningTipTime: string | null;
          timezone: string | null;
          location: { lat: number; lng: number; city: string | null } | null;
          reminderNudgeSnoozedUntil: string | null;
          caughtUpHiddenUntil: string | null;
          bedsNudgeDismissedAt: string | null;
          feedbackStripHiddenUntil: string | null;
        };
      }>({
        query: gql`
          query MyUserSettings {
            myUserSettings {
              name frostThreshold heatThreshold windThreshold
              alertsEnabled locale
              smartTipsEnabled morningTipTime eveningTipTime timezone
              location { lat lng city }
              reminderNudgeSnoozedUntil
              caughtUpHiddenUntil
              bedsNudgeDismissedAt
              feedbackStripHiddenUntil
            }
          }
        `,
        fetchPolicy: 'network-only',
      });
      const s = result.data?.myUserSettings;
      if (s) {
        this.name.set(s.name);
        this.frostThreshold.set(s.frostThreshold);
        this.heatThreshold.set(s.heatThreshold);
        this.windThreshold.set(s.windThreshold);
        this.alertsEnabled.set(s.alertsEnabled);
        this.locale.set(s.locale);
        this.smartTipsEnabled.set(s.smartTipsEnabled);
        this.morningTipTime.set(s.morningTipTime);
        this.eveningTipTime.set(s.eveningTipTime);
        this.timezone.set(s.timezone);
        this.location.set(s.location);
        this.reminderNudgeSnoozedUntil.set(s.reminderNudgeSnoozedUntil ? new Date(s.reminderNudgeSnoozedUntil) : null);
        this.caughtUpHiddenUntil.set(s.caughtUpHiddenUntil ? new Date(s.caughtUpHiddenUntil) : null);
        this.bedsNudgeDismissed.set(!!s.bedsNudgeDismissedAt);
        this.feedbackStripHiddenUntil.set(s.feedbackStripHiddenUntil ? new Date(s.feedbackStripHiddenUntil) : null);
        this.syncDefaults(s.timezone, s.locale);
      }
    } catch (err) {
      console.error('Failed to load user settings:', err);
    } finally {
      this.loaded.set(true);
    }
  }

  /**
   * Keep the stored timezone in step with the browser's current zone (so the backend
   * schedules tips at the user's real local time) and give accounts with no saved
   * language the one the app is showing (so pushes and emails match). Saved silently
   * in one request, and only when something actually changed.
   */
  private syncDefaults(storedTz: string | null, storedLocale: string | null): void {
    const patch: { timezone?: string; locale?: string } = {};
    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (browserTz && browserTz !== storedTz) { this.timezone.set(browserTz); patch.timezone = browserTz; }
    if (!storedLocale) {
      const active = this.transloco.getActiveLang();
      this.locale.set(active);
      patch.locale = active;
    }
    if (Object.keys(patch).length) this.persist(patch, true);
  }

  setName(value: string | null) { this.name.set(value); return this.persist({ name: value }); }
  setSmartTipsEnabled(value: boolean | null) { this.smartTipsEnabled.set(value); return this.persist({ smartTipsEnabled: value }); }
  setMorningTipTime(value: string | null) { this.morningTipTime.set(value); return this.persist({ morningTipTime: value }); }
  setEveningTipTime(value: string | null) { this.eveningTipTime.set(value); return this.persist({ eveningTipTime: value }); }
  setLocation(value: { lat: number; lng: number; city?: string | null } | null, silent = false): Promise<boolean> {
    this.location.set(value);
    return this.persist({ location: value }, silent);
  }

  setFrostThreshold(value: number | null) { this.frostThreshold.set(value); return this.persist({ frostThreshold: value }); }
  setHeatThreshold(value: number | null) { this.heatThreshold.set(value); return this.persist({ heatThreshold: value }); }
  setWindThreshold(value: number | null) { this.windThreshold.set(value); return this.persist({ windThreshold: value }); }
  setAlertsEnabled(value: boolean | null) { this.alertsEnabled.set(value); return this.persist({ alertsEnabled: value }); }
  setLocale(value: string | null) {
    this.locale.set(value);
    // Keep the signed-out pages on this device in the same language.
    if (isLocale(value)) this.chooseDeviceLocale(value);
    return this.persist({ locale: value });
  }

  /** "Not now" on Home's set-a-reminder card: hidden for 14 days (the server sets the date). Quiet: no Saved toast. */
  async snoozeReminderNudge(): Promise<boolean> {
    // Hide at once; the server's answer replaces this guess.
    this.reminderNudgeSnoozedUntil.set(new Date(Date.now() + 14 * 86_400_000));
    try {
      const result = await this.apolloClient.mutate<{ snoozeReminderNudge: { reminderNudgeSnoozedUntil: string | null } }>({
        mutation: gql`mutation SnoozeReminderNudge { snoozeReminderNudge { reminderNudgeSnoozedUntil } }`,
      });
      const until = result.data?.snoozeReminderNudge.reminderNudgeSnoozedUntil;
      this.reminderNudgeSnoozedUntil.set(until ? new Date(until) : null);
      return true;
    } catch (err) {
      console.error('Failed to snooze the reminder card:', err);
      this.reminderNudgeSnoozedUntil.set(null);
      this.toast.error('common.saveFailed');
      return false;
    }
  }

  /** "Not now" on the Plants beds card: hidden for good. Quiet: no Saved toast. */
  async dismissBedsNudge(): Promise<boolean> {
    this.bedsNudgeDismissed.set(true);
    try {
      await this.apolloClient.mutate({ mutation: gql`mutation DismissBedsNudge { dismissBedsNudge { bedsNudgeDismissedAt } }` });
      return true;
    } catch (err) {
      console.error('Failed to dismiss the beds card:', err);
      this.bedsNudgeDismissed.set(false);
      this.toast.error('common.saveFailed');
      return false;
    }
  }

  /** ✕ on Home's All caught up card: hidden until `until` (the reminder it named). Quiet: no Saved toast. */
  async hideCaughtUp(until: Date): Promise<boolean> {
    const previous = this.caughtUpHiddenUntil();
    this.caughtUpHiddenUntil.set(until);
    try {
      const result = await this.apolloClient.mutate<{ hideCaughtUp: { caughtUpHiddenUntil: string | null } }>({
        mutation: gql`mutation HideCaughtUp($until: String!) { hideCaughtUp(until: $until) { caughtUpHiddenUntil } }`,
        variables: { until: until.toISOString() },
      });
      const saved = result.data?.hideCaughtUp.caughtUpHiddenUntil;
      this.caughtUpHiddenUntil.set(saved ? new Date(saved) : null);
      return true;
    } catch (err) {
      console.error('Failed to hide the caught-up card:', err);
      this.caughtUpHiddenUntil.set(previous);
      this.toast.error('common.saveFailed');
      return false;
    }
  }

  async resetWeatherThresholds(): Promise<boolean> {
    this.frostThreshold.set(null);
    this.heatThreshold.set(null);
    this.windThreshold.set(null);
    return this.persist({ frostThreshold: null, heatThreshold: null, windThreshold: null });
  }

  private async persist(args: {
    name?: string | null;
    frostThreshold?: number | null;
    heatThreshold?: number | null;
    windThreshold?: number | null;
    alertsEnabled?: boolean | null;
    locale?: string | null;
    smartTipsEnabled?: boolean | null;
    morningTipTime?: string | null;
    eveningTipTime?: string | null;
    timezone?: string | null;
    location?: { lat: number; lng: number; city?: string | null } | null;
  }, silent = false): Promise<boolean> {
    try {
      const result = await this.apolloClient.mutate<{
        updateUserSettings: {
          name: string | null;
          frostThreshold: number | null;
          heatThreshold: number | null;
          windThreshold: number | null;
          alertsEnabled: boolean | null;
          locale: string | null;
          smartTipsEnabled: boolean | null;
          morningTipTime: string | null;
          eveningTipTime: string | null;
          timezone: string | null;
          location: { lat: number; lng: number; city: string | null } | null;
        };
      }>({
        mutation: gql`
          mutation UpdateUserSettings(
            $name: String,
            $frostThreshold: Float, $heatThreshold: Float, $windThreshold: Float,
            $alertsEnabled: Boolean,
            $locale: String,
            $smartTipsEnabled: Boolean, $morningTipTime: String, $eveningTipTime: String,
            $timezone: String,
            $location: UserLocationInput
          ) {
            updateUserSettings(
              name: $name,
              frostThreshold: $frostThreshold, heatThreshold: $heatThreshold, windThreshold: $windThreshold,
              alertsEnabled: $alertsEnabled,
              locale: $locale,
              smartTipsEnabled: $smartTipsEnabled, morningTipTime: $morningTipTime, eveningTipTime: $eveningTipTime,
              timezone: $timezone,
              location: $location
            ) {
              name frostThreshold heatThreshold windThreshold
              alertsEnabled locale
              smartTipsEnabled morningTipTime eveningTipTime timezone
              location { lat lng city }
            }
          }
        `,
        variables: args,
      });
      // Sync local state to canonical backend response
      const s = result.data?.updateUserSettings;
      if (s) {
        this.name.set(s.name);
        this.frostThreshold.set(s.frostThreshold);
        this.heatThreshold.set(s.heatThreshold);
        this.windThreshold.set(s.windThreshold);
        this.alertsEnabled.set(s.alertsEnabled);
        this.locale.set(s.locale);
        this.smartTipsEnabled.set(s.smartTipsEnabled);
        this.morningTipTime.set(s.morningTipTime);
        this.eveningTipTime.set(s.eveningTipTime);
        this.timezone.set(s.timezone);
        this.location.set(s.location);
      }
      if (!silent) this.toast.success('common.saved');
      return true;
    } catch (err) {
      console.error('Failed to save user settings:', err);
      // Background syncs stay quiet; anything the user changed is reported
      // and reverted to what the server actually holds.
      if (!silent) {
        this.toast.error('common.saveFailed', undefined, reportFor('saveSettings', err));
        await this.loadFromBackend();
      }
      return false;
    }
  }
}

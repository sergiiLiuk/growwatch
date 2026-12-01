import { Component, ElementRef, OnInit, effect, inject, signal, viewChild } from '@angular/core';
import { ToastService } from '../../core/services/toast.service';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PushService, pushResultMessage } from '../../core/services/push.service';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { errorKey } from '../../core/utils/error-key';
import { AuthService } from '../../core/services/auth.service';
import { UserSettingsService } from '../../core/services/user-settings.service';
import { IconComponent } from '../../shared/components/atoms/icon.component';
import { FieldComponent } from '../../shared/components/field/field.component';
import { InputDirective } from '../../shared/components/field/input.directive';
import { SwitchComponent } from '../../shared/components/switch/switch.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { LoadingComponent } from '../../shared/components/atoms/loading.component';
import { LoadErrorComponent } from '../../shared/components/atoms/load-error.component';
import { STORAGE_KEYS } from '../../core/constants/storage-keys';
import { WeatherService } from '../../core/services/weather.service';
import { ProCardComponent } from './pro-card.component';
import { environment } from '../../../environments/environment';
import { CityResult, cityLabel } from '../../core/utils/location';

@Component({
  selector: 'app-settings',
  imports: [LoadingComponent, FormsModule, RouterLink, IconComponent, LoadErrorComponent, TranslocoDirective, DialogComponent, FieldComponent, InputDirective, SwitchComponent, PageHeaderComponent, ProCardComponent],
  template: `
    <div class="gw-page" *transloco="let t">

      <app-page-header [title]="t('settings.title')" [subtitle]="t('settings.subtitle')" />

      <!-- Tabs -->
      <div class="sticky top-0 z-30 -mx-4 px-4 py-2 mb-3 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/70">
        <div role="tablist" [attr.aria-label]="t('settings.title')" class="flex gap-1 bg-gw-surface-muted rounded-xl p-1">
          @for (tab of tabs; track tab) {
            <button type="button" role="tab" [id]="'settings-tab-' + tab"
                    [attr.aria-selected]="activeTab() === tab"
                    [attr.aria-controls]="activeTab() === tab ? 'settings-panel-' + tab : null"
                    [attr.tabindex]="activeTab() === tab ? 0 : -1"
                    (click)="activeTab.set(tab)" (keydown)="onTabKey($event)"
                    class="flex-1 min-h-11 text-caption font-medium px-3 rounded-xl transition-colors"
                    [class.bg-white]="activeTab() === tab"
                    [class.text-gw-green-dark]="activeTab() === tab"
                    [class.shadow-gw-sm]="activeTab() === tab"
                    [class.text-gw-muted]="activeTab() !== tab">
              {{ t('settings.tab.' + tab) }}
            </button>
          }
        </div>
      </div>

      @if (activeTab() === 'prefs') {
      <div role="tabpanel" id="settings-panel-prefs" aria-labelledby="settings-tab-prefs">
      <!-- Display name: personalisation (the Home greeting), so it sits with the preferences. -->
      <div class="mb-5">
        <div class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.profile') }}</div>
        <div class="bg-white shadow-gw-sm rounded-2xl p-4">
          <app-field label="settings.displayName" hint="settings.displayNameHint">
            <input gwInput type="text" maxlength="40"
                   [ngModel]="nameDraft()" (ngModelChange)="onNameInput($event)" (blur)="saveName()"
                   [placeholder]="t('settings.displayNamePlaceholder')" />
          </app-field>
        </div>
      </div>

      <!-- Language -->
      <div class="mb-5">
        <div class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.language') }}</div>
        <div class="bg-white shadow-gw-sm rounded-2xl overflow-hidden">
          @for (loc of localeOptions; track loc.code; let last = $last) {
            <button type="button" (click)="settings.setLocale(loc.code)"
                    class="w-full min-h-11 flex items-center gap-3 p-4 text-left transition-colors hover:bg-gw-surface-muted"
                    [class.border-b]="!last"
                    [class.border-gw-border]="!last">
              <span class="text-title leading-none">{{ loc.flag }}</span>
              <span class="flex-1 text-body font-medium text-gw-text">{{ loc.label }}</span>
              @if (settings.effectiveLocale() === loc.code) {
                <app-icon name="check" class="w-4 h-4 text-gw-green-dark" />
              }
            </button>
          }
        </div>
      </div>

      <!-- Notifications -->
      <div class="mb-5">
        <div class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.notifications') }}</div>
        <div class="bg-white shadow-gw-sm rounded-2xl overflow-hidden">
          <div class="p-4 border-b border-gw-border">
            <app-switch label="settings.smartAlerts" description="settings.smartAlertsDescription"
                        [checked]="settings.effectiveAlertsEnabled()"
                        (toggled)="settings.setAlertsEnabled($event)" />
          </div>
          <div class="p-4">
            <app-switch label="settings.pushNotifications"
                        [description]="push.isSupported() ? 'settings.pushNotificationsDescription' : 'settings.pushNotSupported'"
                        [checked]="push.enabled()"
                        [disabled]="!push.isSupported()" [busy]="pushBusy()"
                        (toggled)="togglePush()" />
          </div>
          <div id="push-message" aria-live="polite">
            @if (pushMessage(); as message) {
              <p class="px-4 pb-4 -mt-1 text-small text-gw-red-dark">{{ t(message) }}</p>
            }
          </div>
        </div>
      </div>

      <!-- Garden location -->
      <div class="mb-5">
        <div class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.location') }}</div>
        <div class="bg-white shadow-gw-sm rounded-2xl p-4 flex flex-col gap-3">
          <div>
            <div class="text-body font-medium text-gw-text">
              <span aria-hidden="true">📍</span> {{ settings.location() ? (settings.location()?.city || t('settings.yourLocation')) : t('settings.locationNotSet') }}
            </div>
            <div class="text-small text-gw-muted mt-0.5">{{ t('settings.locationHint') }}</div>
          </div>

          <button type="button" (click)="useMyLocation()" [disabled]="locating()" class="btn-primary">
            {{ locating() ? t('settings.locating') : t('settings.useMyLocation') }}
          </button>
          @if (locationError(); as err) {
            <p class="text-small text-gw-red-dark" role="alert">{{ err === 'denied' ? t('settings.locationDenied') : t('settings.locationUnavailable') }}</p>
          }

          <form class="flex gap-2 items-end" (ngSubmit)="searchCity()">
            <div class="flex-1 min-w-0">
              <app-field label="settings.citySearchPlaceholder">
                <input id="city-search" gwInput type="text" name="city" [(ngModel)]="cityQuery"
                       [placeholder]="t('settings.citySearchPlaceholder')"
                       autocomplete="off" />
              </app-field>
            </div>
            <button type="submit" [disabled]="citySearching() || cityQuery.trim().length < 2" class="btn-secondary">
              {{ t('settings.citySearch') }}
            </button>
          </form>

          <div aria-live="polite">
          @if (cityResults().length > 0) {
            <ul class="flex flex-col divide-y divide-gw-border rounded-xl border border-gw-border overflow-hidden">
              @for (c of cityResults(); track c.lat + ',' + c.lng) {
                <li>
                  <button type="button" (click)="pickCity(c)"
                          class="w-full min-h-11 px-3 py-2 text-left text-body text-gw-text hover:bg-gw-surface-muted">
                    {{ cityLabel(c) }}
                  </button>
                </li>
              }
            </ul>
          } @else if (citySearched() && !citySearching()) {
            <p class="text-small text-gw-muted">{{ t('settings.cityNoResults') }}</p>
          }
          </div>
        </div>
      </div>

      <!-- Weather warnings -->
      <div class="mb-5">
        <div class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.weatherWarnings') }}</div>
        <div class="bg-white shadow-gw-sm rounded-2xl p-4 flex flex-col gap-3">

          <div class="flex items-center gap-3">
            <label for="frost-threshold" class="text-small text-gw-text flex-1"><span aria-hidden="true">🥶</span> {{ t('settings.frostThreshold') }}</label>
            <select id="frost-threshold" gwInput="inline" class="w-24"
                    [ngModel]="settings.effectiveFrostThreshold()" (ngModelChange)="onFrostChange($event)">
              @for (f of frostOptions; track f) {
                <option [ngValue]="f">{{ f }}°C</option>
              }
            </select>
          </div>

          <div class="flex items-center gap-3">
            <label for="heat-threshold" class="text-small text-gw-text flex-1"><span aria-hidden="true">🥵</span> {{ t('settings.heatThreshold') }}</label>
            <select id="heat-threshold" gwInput="inline" class="w-24"
                    [ngModel]="settings.effectiveHeatThreshold()" (ngModelChange)="onHeatChange($event)">
              @for (h of heatOptions; track h) {
                <option [ngValue]="h">{{ h }}°C</option>
              }
            </select>
          </div>

          <div class="flex items-center gap-3">
            <label for="wind-threshold" class="text-small text-gw-text flex-1"><span aria-hidden="true">💨</span> {{ t('settings.windThreshold') }}</label>
            <select id="wind-threshold" gwInput="inline" class="w-28"
                    [ngModel]="settings.effectiveWindThreshold()" (ngModelChange)="onWindChange($event)">
              @for (w of windOptions; track w) {
                <option [ngValue]="w">{{ w }} m/s</option>
              }
            </select>
          </div>

        </div>
        <div class="flex items-center justify-between mt-2 px-1">
          <p class="text-caption text-gw-muted flex-1">
            {{ t('settings.weatherWarningsHint') }}
          </p>
          <button type="button" (click)="resetWeatherThresholds()" class="btn-text ml-3 shrink-0">
            {{ t('settings.resetTo') }}
          </button>
        </div>
      </div>

      <!-- Smart tips -->
      @if (auth.hasFeature('ai')) {
      <div class="mb-5">
        <div class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.smartTips') }}</div>
        <div class="bg-white shadow-gw-sm rounded-2xl overflow-hidden">
          <div class="p-4 border-b border-gw-border">
            <app-switch label="settings.smartTipsEnabled"
                        [checked]="settings.effectiveSmartTipsEnabled()"
                        (toggled)="onSmartTipsEnabledChange($event)" />
          </div>
          <div class="flex items-center gap-3 p-4 border-b border-gw-border">
            <label for="morning-tip-time" class="text-small text-gw-muted flex-1"><span aria-hidden="true">🌅</span> {{ t('settings.morningTipTime') }}</label>
            <input id="morning-tip-time" gwInput="inline" type="time" [ngModel]="settings.effectiveMorningTipTime()"
                   (ngModelChange)="onMorningTipTimeChange($event)"
                   [disabled]="!settings.effectiveSmartTipsEnabled()" />
          </div>
          <div class="flex items-center gap-3 p-4">
            <label for="evening-tip-time" class="text-small text-gw-muted flex-1"><span aria-hidden="true">🌇</span> {{ t('settings.eveningTipTime') }}</label>
            <input id="evening-tip-time" gwInput="inline" type="time" [ngModel]="settings.effectiveEveningTipTime()"
                   (ngModelChange)="onEveningTipTimeChange($event)"
                   [disabled]="!settings.effectiveSmartTipsEnabled()" />
          </div>
        </div>
        <p class="text-caption text-gw-muted mt-2 px-1">{{ t('settings.smartTipsHint') }}</p>
      </div>
      }

      @if (auth.isSuperuser()) {
      <!-- Debug info (superusers only) -->
      <div class="mt-5">
        <div class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.debug') }}</div>
        <div class="bg-white shadow-gw-sm rounded-2xl overflow-hidden">
          <div class="p-4" [class.border-b]="showDebug" [class.border-gw-border]="showDebug">
            <app-switch label="settings.debug" [checked]="showDebug" (toggled)="toggleDebug()" />
          </div>
          @if (showDebug) {
            <div class="font-mono text-caption">
              <div class="flex items-center gap-3 p-3 border-b border-gw-border">
                <span class="text-gw-muted w-16 shrink-0">{{ t('settings.userId') }}</span>
                <span class="text-gw-text break-all flex-1">{{ userId() || '—' }}</span>
                <button type="button" (click)="copy(userId())" class="btn-text shrink-0">{{ t('settings.copy') }}</button>
              </div>
              <div class="flex items-start gap-3 p-3 border-b border-gw-border">
                <span class="text-gw-muted w-16 shrink-0">{{ t('settings.email') }}</span>
                <span class="text-gw-text break-all flex-1">{{ userEmail() || '—' }}</span>
              </div>
              <div class="flex items-start gap-3 p-3">
                <span class="text-gw-muted w-16 shrink-0">{{ t('settings.role') }}</span>
                <span class="text-gw-text break-all flex-1">{{ userRole() || '—' }}</span>
              </div>
            </div>
          }
        </div>
      </div>
      }

      <app-pro-card />
      </div>
      }

      @if (activeTab() === 'account') {
      <div role="tabpanel" id="settings-panel-account" aria-labelledby="settings-tab-account">
      <!-- About -->
      <div>
        <div class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.about') }}</div>
        <div class="bg-white shadow-gw-sm rounded-2xl overflow-hidden">
          <div class="flex items-center gap-3 p-4 border-b border-gw-border">
            <div class="text-small text-gw-muted flex-1">{{ t('settings.app') }}</div>
            <div class="text-small text-gw-text">GrowWatch</div>
          </div>
          <div class="flex items-center gap-3 p-4">
            <div class="text-small text-gw-muted flex-1">{{ t('settings.version') }}</div>
            <div class="text-small text-gw-text">{{ appVersion }}</div>
          </div>
        </div>
      </div>

      <!-- Help & legal -->
      <div class="mt-5">
        <div class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.helpLegal') }}</div>
        <div class="bg-white shadow-gw-sm rounded-2xl overflow-hidden">
          <a routerLink="/privacy"
             class="flex items-center gap-3 p-4 min-h-11 border-b border-gw-border hover:bg-gw-surface-muted transition-colors">
            <span class="flex-1 text-body text-gw-text">{{ t('settings.privacyPolicy') }}</span>
            <app-icon name="chevron-right" class="w-4 h-4 text-gw-muted" />
          </a>
          <a routerLink="/terms"
             class="flex items-center gap-3 p-4 min-h-11 border-b border-gw-border hover:bg-gw-surface-muted transition-colors">
            <span class="flex-1 text-body text-gw-text">{{ t('settings.terms') }}</span>
            <app-icon name="chevron-right" class="w-4 h-4 text-gw-muted" />
          </a>
          <a href="mailto:sergiiliuk@gmail.com"
             class="flex items-center gap-3 p-4 min-h-11 hover:bg-gw-surface-muted transition-colors">
            <span class="flex-1 text-body text-gw-text">{{ t('settings.contact') }}</span>
            <span class="text-small text-gw-muted min-w-0 truncate">sergiiliuk&#64;gmail.com</span>
          </a>
        </div>
      </div>

      <!-- Account -->
      <div class="mt-5 lg:hidden">
        <div class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.account') }}</div>
        <button type="button" (click)="logout()"
                class="w-full min-h-11 bg-white shadow-gw-sm rounded-2xl p-4 flex items-center gap-3 hover:bg-gw-surface-muted transition-colors">
          <div class="w-8 h-8 rounded-full bg-gw-red-light flex items-center justify-center shrink-0">
            <app-icon name="logout" class="w-4 h-4 text-gw-red-dark" />
          </div>
          <div class="flex-1 text-left">
            <div class="text-body font-medium text-gw-red-dark">{{ t('nav.logout') }}</div>
            <div class="text-caption text-gw-muted mt-0.5">{{ userEmail() }}</div>
          </div>
        </button>
      </div>

      <!-- Privacy — data export (GDPR Art. 20). Hidden for demo accounts. -->
      @if (!auth.isDemo()) {
        <div class="mt-6">
          <div class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.privacy') }}</div>
          <div class="bg-white shadow-gw-sm rounded-2xl p-4 flex items-start gap-3">
            <div class="flex-1">
              <div class="text-small font-medium text-gw-text">{{ t('settings.exportData') }}</div>
              <p class="text-small text-gw-muted mt-0.5">{{ t('settings.exportDataDescription') }}</p>
              @if (exportError()) {
                <p class="text-small text-gw-red-dark mt-1.5" role="alert">{{ t(exportError()!) }}</p>
              }
            </div>
            <button type="button" (click)="downloadExport()" [disabled]="exporting()" class="btn-secondary shrink-0">
              {{ exporting() ? t('settings.exporting') : t('settings.download') }}
            </button>
          </div>
        </div>
      }

      <!-- Danger zone — permanent account deletion. Hidden for demo accounts. -->
      @if (!auth.isDemo()) {
        <div class="mt-6">
          <div class="text-caption text-gw-red-dark mb-2 font-medium uppercase tracking-wide">{{ t('settings.dangerZone') }}</div>
          <div class="bg-white border border-gw-red-light rounded-2xl p-4 flex items-start gap-3">
            <div class="flex-1">
              <div class="text-small font-medium text-gw-text">{{ t('settings.deleteAccount') }}</div>
              <p class="text-small text-gw-muted mt-0.5">{{ t('settings.deleteAccountDescription') }}</p>
            </div>
            <button type="button" (click)="openDeleteAccount()"
                    class="btn-secondary text-gw-red-dark border-gw-red-dark shrink-0">
              {{ t('settings.deleteAccount') }}
            </button>
          </div>
        </div>
      }
      </div>
      }

      <app-dialog [open]="deleteAccountOpen()" [title]="t('settings.deleteAccountTitle')" (closed)="cancelDeleteAccount()">
        @if (accountTypeError()) {
          <app-load-error (retry)="loadAccountType()" />
        } @else if (hasPassword() === null) {
          <app-loading />
        } @else if (hasPassword() === true) {
          <p class="text-body text-gw-muted mb-4">{{ t('settings.deleteAccountBody') }}</p>
          <app-field label="settings.confirmPassword">
            <input id="delete-confirm" gwInput #deleteInput autofocus type="password"
                   [(ngModel)]="deleteConfirm"
                   autocomplete="current-password" />
          </app-field>
        } @else {
          <p class="text-body text-gw-muted mb-4">{{ t('settings.deleteAccountBodyNoPassword') }}</p>
          <app-field label="settings.confirmEmail">
            <input id="delete-confirm" gwInput #deleteInput autofocus type="email" inputmode="email"
                   [(ngModel)]="deleteConfirm"
                   [placeholder]="auth.user()?.email ?? ''"
                   autocomplete="off" autocapitalize="off" />
          </app-field>
        }
        @if (deleteError()) {
          <p class="text-small text-gw-red-dark mt-2" role="alert">{{ deleteError() }}</p>
        }
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancelDeleteAccount()" [disabled]="deleting()" class="btn-secondary flex-1">
            {{ t('settings.cancel') }}
          </button>
          <button type="button" (click)="confirmDeleteAccount()"
                  [disabled]="deleting() || !deleteConfirm || hasPassword() === null || accountTypeError()"
                  class="btn-danger flex-1">
            {{ deleting() ? t('settings.deletingAccount') : t('settings.confirmDeleteAccount') }}
          </button>
        </div>
      </app-dialog>

      <app-dialog [open]="disableConfirmOpen()" [title]="t('settings.disablePushTitle')" [subtitle]="t('settings.disablePushBody')"
                  (closed)="cancelDisablePush()">
        <div dialog-actions class="flex gap-3">
          <button type="button" (click)="cancelDisablePush()" [disabled]="disabling()" class="btn-secondary flex-1">
            {{ t('settings.cancel') }}
          </button>
          <button type="button" (click)="confirmDisablePush()" [disabled]="disabling()" class="btn-primary flex-1">
            {{ disabling() ? t('settings.disabling') : t('settings.disablePushConfirm') }}
          </button>
        </div>
      </app-dialog>

    </div>
  `,
})
export class SettingsComponent implements OnInit {
  auth = inject(AuthService);
  private readonly deleteInput = viewChild<ElementRef<HTMLInputElement>>('deleteInput');

  constructor() {
    // The field renders after the account type loads, which can be after showModal(); focus it when it appears.
    effect(() => {
      const el = this.deleteInput()?.nativeElement;
      if (el && el.closest('dialog[open]')) el.focus();
    });
  }
  settings = inject(UserSettingsService);
  push = inject(PushService);
  private toast = inject(ToastService);
  /** "1.0.0 (0ae727f)" in production builds; set by scripts/set-env.js. */
  protected readonly appVersion = environment.appVersion;
  private weather = inject(WeatherService);

  // Garden location
  locating = signal(false);
  locationError = signal<'denied' | 'unavailable' | null>(null);
  pickingCity = signal(false);
  cityQuery = '';
  citySearching = signal(false);
  citySearched = signal(false);
  cityResults = signal<CityResult[]>([]);
  cityLabel = cityLabel;

  async useMyLocation() {
    if (this.locating()) return;
    this.locating.set(true);
    this.locationError.set(null);
    try {
      const result = await this.weather.useDeviceLocation();
      if (result !== 'ok') this.locationError.set(result);
    } finally {
      this.locating.set(false);
    }
  }

  async searchCity() {
    if (this.citySearching() || this.cityQuery.trim().length < 2) return;
    this.citySearching.set(true);
    try {
      this.cityResults.set(await this.weather.searchCities(this.cityQuery, this.transloco.getActiveLang()));
      this.citySearched.set(true);
    } catch (err) {
      console.error('City search failed:', err);
      this.cityResults.set([]);
      this.toast.error('common.loadFailedBody');
    } finally {
      this.citySearching.set(false);
    }
  }

  async pickCity(c: CityResult) {
    if (this.pickingCity()) return;
    this.pickingCity.set(true);
    try {
      const ok = await this.weather.setLocation({ lat: c.lat, lng: c.lng, city: c.name });
      if (!ok) return;
      this.cityQuery = '';
      this.cityResults.set([]);
      this.citySearched.set(false);
      this.locationError.set(null);
      document.getElementById('city-search')?.focus();
    } finally {
      this.pickingCity.set(false);
    }
  }

  disableConfirmOpen = signal(false);
  disabling = signal(false);

  // Top-level tab — splits app preferences from account settings
  readonly tabs = ['prefs', 'account'] as const;
  activeTab = signal<'prefs' | 'account'>('prefs');

  /** Left/Right arrows move focus and selection between tabs. */
  onTabKey(e: KeyboardEvent) {
    const i = this.tabs.indexOf(this.activeTab());
    let n: number;
    if (e.key === 'ArrowRight') n = (i + 1) % this.tabs.length;
    else if (e.key === 'ArrowLeft') n = (i - 1 + this.tabs.length) % this.tabs.length;
    else return;
    e.preventDefault();
    this.activeTab.set(this.tabs[n]);
    document.getElementById('settings-tab-' + this.tabs[n])?.focus();
  }

  // Display name editor — drafted locally then persisted on blur so we don't
  // hit the backend on every keystroke.
  nameDraft = signal<string>(this.settings.name() ?? '');

  onNameInput(value: string) { this.nameDraft.set(value); }

  async saveName() {
    const trimmed = this.nameDraft().trim();
    const next = trimmed.length > 0 ? trimmed.slice(0, 40) : null;
    if (next === (this.settings.name() ?? null)) return;
    await this.settings.setName(next);
    this.nameDraft.set(this.settings.name() ?? '');
  }

  // Account deletion flow
  deleteAccountOpen = signal(false);
  exporting = signal(false);
  exportError = signal<string | null>(null);

  async downloadExport() {
    if (this.exporting()) return;
    this.exportError.set(null);
    this.exporting.set(true);
    try {
      await this.auth.exportMyData();
    } catch (err: any) {
      this.exportError.set(errorKey(err, 'settings.exportFailed'));
    } finally {
      this.exporting.set(false);
    }
  }
  /** The typed confirmation: the password, or the email address for accounts without a password. */
  deleteConfirm = '';
  /** null while the account type is still being checked. */
  hasPassword = signal<boolean | null>(null);
  accountTypeError = signal(false);
  deleting = signal(false);
  deleteError = signal('');
  private transloco = inject(TranslocoService);

  async openDeleteAccount() {
    this.hasPassword.set(null);
    this.accountTypeError.set(false);
    this.deleteConfirm = '';
    this.deleteError.set('');
    this.deleteAccountOpen.set(true);
    await this.loadAccountType();
  }

  async loadAccountType() {
    this.hasPassword.set(null);
    this.accountTypeError.set(false);
    try {
      this.hasPassword.set(await this.auth.accountHasPassword());
    } catch (err) {
      console.error('Failed to check account type:', err);
      this.accountTypeError.set(true);
    }
  }

  cancelDeleteAccount() {
    if (this.deleting()) return;
    this.deleteAccountOpen.set(false);
    this.deleteConfirm = ''; // the dialog stays in the DOM; drop the typed password
  }

  async confirmDeleteAccount() {
    if (this.deleting() || !this.deleteConfirm || this.hasPassword() === null) return;
    this.deleting.set(true);
    this.deleteError.set('');
    try {
      await this.auth.deleteAccount(
        this.hasPassword() === true ? { password: this.deleteConfirm } : { confirmEmail: this.deleteConfirm },
      );
      // auth.deleteAccount calls logout() which navigates to /login.
    } catch (err: any) {
      const key = errorKey(err, 'settings.deleteAccountFailed');
      this.deleteError.set(String(this.transloco.translate(key)));
      this.deleting.set(false);
    }
  }

  pushBusy = signal(false);
  /** Why the last attempt to turn push on did not work (translation key), shown under the switch. */
  pushMessage = signal<string | null>(null);

  async togglePush() {
    if (this.pushBusy()) return;
    if (this.push.enabled()) {
      // Confirm first; turning push off only affects this device, reminders stay on.
      this.disableConfirmOpen.set(true);
      return;
    }
    this.pushBusy.set(true);
    try {
      this.pushMessage.set(pushResultMessage(await this.push.subscribe()));
    } finally {
      this.pushBusy.set(false);
    }
  }

  /** Unsubscribes this device only. Reminders stay enabled (Home and the calendar still show them). */
  async confirmDisablePush() {
    this.disabling.set(true);
    try {
      if (!(await this.push.unsubscribe())) this.toast.error('common.saveFailed');
    } finally {
      this.disabling.set(false);
      this.disableConfirmOpen.set(false);
    }
  }

  cancelDisablePush() {
    if (this.disabling()) return;
    this.disableConfirmOpen.set(false);
  }
  private readonly STORAGE_KEY = STORAGE_KEYS.SETTINGS;

  userEmail = () => this.auth.user()?.email ?? '';
  userId = () => this.auth.user()?.userId ?? '';
  userRole = () => this.auth.user()?.role ?? '';

  // showDebug stays in localStorage — purely client-only UI state (per device/browser).
  private readonly DEBUG_KEY = STORAGE_KEYS.DEBUG;
  showDebug = localStorage.getItem(this.DEBUG_KEY) === '1';

  toggleDebug() {
    this.showDebug = !this.showDebug;
    localStorage.setItem(this.DEBUG_KEY, this.showDebug ? '1' : '0');
  }

  async copy(value: string) {
    if (!value) return;
    try { await navigator.clipboard.writeText(value); } catch {}
  }

  readonly frostOptions = Array.from({ length: 11 }, (_, i) => i - 5); // -5..5
  readonly heatOptions = Array.from({ length: 11 }, (_, i) => 28 + i); // 28..38
  readonly windOptions = [5, 8, 10, 12, 14, 17, 20, 25, 30]; // m/s — light breeze through severe gale

  readonly localeOptions = [
    { code: 'en', label: 'English',  flag: '🇬🇧' },
    { code: 'da', label: 'Dansk',    flag: '🇩🇰' },
  ];

  onFrostChange(value: number | null) {
    const v = typeof value === 'number' && Number.isFinite(value) ? value : null;
    this.settings.setFrostThreshold(v);
  }

  onHeatChange(value: number | null) {
    const v = typeof value === 'number' && Number.isFinite(value) ? value : null;
    this.settings.setHeatThreshold(v);
  }

  onWindChange(value: number | null) {
    const v = typeof value === 'number' && Number.isFinite(value) ? value : null;
    this.settings.setWindThreshold(v);
  }

  resetWeatherThresholds() {
    this.settings.resetWeatherThresholds();
  }

  onSmartTipsEnabledChange(value: boolean) {
    this.settings.setSmartTipsEnabled(value);
  }

  onMorningTipTimeChange(value: string | null) {
    const v = typeof value === 'string' && /^\d{2}:\d{2}$/.test(value) ? value : null;
    this.settings.setMorningTipTime(v);
  }

  onEveningTipTimeChange(value: string | null) {
    const v = typeof value === 'string' && /^\d{2}:\d{2}$/.test(value) ? value : null;
    this.settings.setEveningTipTime(v);
  }

  ngOnInit() {
    // Stale localStorage cleanup — these fields now live in the DB
    const raw = localStorage.getItem(this.STORAGE_KEY);
    if (raw) localStorage.removeItem(this.STORAGE_KEY);
    if (this.push.isSupported() && !this.push.enabled()) void this.push.prepare();
  }

  logout() { this.auth.logout(); }

}

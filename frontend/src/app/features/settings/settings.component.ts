import { Component, ElementRef, OnInit, effect, inject, signal, viewChild } from '@angular/core';
import { ToastService } from '../../core/services/toast.service';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PushService, pushResultMessage } from '../../core/services/push.service';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AuthService } from '../../core/services/auth.service';
import { UserSettingsService } from '../../core/services/user-settings.service';
import { IconComponent } from '../../shared/components/atoms/icon.component';
import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { LoadErrorComponent } from '../../shared/components/atoms/load-error.component';
import { STORAGE_KEYS } from '../../core/constants/storage-keys';
import { WeatherService } from '../../core/services/weather.service';
import { CityResult, cityLabel } from '../../core/utils/location';

@Component({
  selector: 'app-settings',
  imports: [FormsModule, RouterLink, IconComponent, LoadErrorComponent, TranslocoDirective, DialogComponent],
  template: `
    <div class="max-w-lg mx-auto px-4 pb-6" *transloco="let t">

      <div class="sticky top-0 z-30 -mx-4 px-4 pt-5 pb-3 mb-3 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/70">
        <h1 class="text-[18px] font-medium text-gray-800">{{ t('settings.title') }}</h1>
        <p class="text-[11px] text-gw-muted mt-0.5">{{ t('settings.subtitle') }}</p>
        <!-- Tabs -->
        <div class="mt-3 flex gap-1 bg-gray-100 rounded-xl p-1">
          @for (tab of tabs; track tab) {
            <button (click)="activeTab.set(tab)"
                    class="flex-1 text-[12px] font-medium py-2 rounded-lg transition-colors"
                    [class.bg-white]="activeTab() === tab"
                    [class.text-gw-green-dark]="activeTab() === tab"
                    [class.shadow-sm]="activeTab() === tab"
                    [class.text-gray-500]="activeTab() !== tab">
              {{ t('settings.tab.' + tab) }}
            </button>
          }
        </div>
      </div>

      @if (activeTab() === 'prefs') {
      <!-- Language -->
      <div class="mb-5">
        <div class="text-[11px] text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.language') }}</div>
        <div class="bg-white shadow-gw-sm rounded-xl overflow-hidden">
          @for (loc of localeOptions; track loc.code; let last = $last) {
            <button (click)="settings.setLocale(loc.code)"
                    class="w-full flex items-center gap-3 p-4 text-left transition-colors hover:bg-gray-50"
                    [class.border-b]="!last"
                    [class.border-gray-100]="!last">
              <span class="text-[18px] leading-none">{{ loc.flag }}</span>
              <span class="flex-1 text-[14px] font-medium text-gray-800">{{ loc.label }}</span>
              @if (settings.effectiveLocale() === loc.code) {
                <app-icon name="check" class="w-4 h-4 text-gw-green-dark" />
              }
            </button>
          }
        </div>
      </div>

      <!-- Notifications -->
      <div class="mb-5">
        <div class="text-[11px] text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.notifications') }}</div>
        <div class="bg-white shadow-gw-sm rounded-xl overflow-hidden">
          <div class="flex items-center gap-3 p-4 border-b border-gray-100">
            <div class="flex-1">
              <div class="text-[14px] font-medium text-gray-800">{{ t('settings.smartAlerts') }}</div>
              <div class="text-[11px] text-gw-muted mt-0.5">{{ t('settings.smartAlertsDescription') }}</div>
            </div>
            <button (click)="settings.setAlertsEnabled(!settings.effectiveAlertsEnabled())"
                    class="w-10 h-6 rounded-full transition-colors relative shrink-0"
                    [class]="settings.effectiveAlertsEnabled() ? 'bg-gw-green' : 'bg-gray-200'">
              <div class="absolute top-1 w-4 h-4 rounded-full bg-white transition-all"
                   [class]="settings.effectiveAlertsEnabled() ? 'left-5' : 'left-1'"></div>
            </button>
          </div>
          <div class="flex items-center gap-3 p-4">
            <div class="flex-1">
              <div id="push-title" class="text-[14px] font-medium text-gray-800">{{ t('settings.pushNotifications') }}</div>
              <div class="text-[11px] text-gw-muted mt-0.5">
                @if (push.isSupported()) {
                  {{ t('settings.pushNotificationsDescription') }}
                } @else {
                  {{ t('settings.pushNotSupported') }}
                }
              </div>
            </div>
            <button (click)="togglePush()" role="switch" [attr.aria-checked]="push.enabled()"
                    aria-labelledby="push-title" aria-describedby="push-message"
                    [disabled]="!push.isSupported() || pushBusy()"
                    class="w-10 h-6 rounded-full transition-colors relative shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                    [class]="push.enabled() ? 'bg-gw-green' : 'bg-gray-200'">
              <div class="absolute top-1 w-4 h-4 rounded-full bg-white transition-all"
                   [class]="push.enabled() ? 'left-5' : 'left-1'"></div>
            </button>
          </div>
          <div id="push-message" aria-live="polite">
            @if (pushMessage(); as message) {
              <p class="px-4 pb-4 -mt-1 text-[12px] leading-5 text-gw-red-dark">{{ t(message) }}</p>
            }
          </div>
        </div>
      </div>

      }

      @if (activeTab() === 'account') {
      <!-- Display name -->
      <div class="mb-5">
        <div class="text-[11px] text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.profile') }}</div>
        <div class="bg-white shadow-gw-sm rounded-xl p-4">
          <label class="block text-[12px] font-medium text-gray-700 mb-1.5">{{ t('settings.displayName') }}</label>
          <input type="text" maxlength="40"
                 [ngModel]="nameDraft()" (ngModelChange)="onNameInput($event)" (blur)="saveName()"
                 [placeholder]="t('settings.displayNamePlaceholder')"
                 class="w-full border-[0.5px] border-gw-border rounded-lg px-3 py-2 text-[13px] outline-none focus:border-gw-green transition-colors" />
          <p class="text-[11px] text-gw-muted mt-1.5">{{ t('settings.displayNameHint') }}</p>
        </div>
      </div>

      }

      @if (activeTab() === 'prefs') {
      <!-- Garden location -->
      <div class="mb-5">
        <div class="text-[11px] text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.location') }}</div>
        <div class="bg-white shadow-gw-sm rounded-xl p-4 flex flex-col gap-3">
          <div>
            <div class="text-[14px] font-medium text-gray-800">
              <span aria-hidden="true">📍</span> {{ settings.location() ? (settings.location()?.city || t('settings.yourLocation')) : t('settings.locationNotSet') }}
            </div>
            <div class="text-[12px] text-gray-600 mt-0.5">{{ t('settings.locationHint') }}</div>
          </div>

          <button type="button" (click)="useMyLocation()" [disabled]="locating()"
                  class="min-h-11 px-4 rounded-xl bg-gw-green-dark text-white text-[14px] font-medium disabled:opacity-40">
            {{ locating() ? t('settings.locating') : t('settings.useMyLocation') }}
          </button>
          @if (locationError(); as err) {
            <p class="text-[13px] text-gw-red-dark" role="alert">{{ err === 'denied' ? t('settings.locationDenied') : t('settings.locationUnavailable') }}</p>
          }

          <form class="flex gap-2" (ngSubmit)="searchCity()">
            <label for="city-search" class="sr-only">{{ t('settings.citySearchPlaceholder') }}</label>
            <input id="city-search" type="text" name="city" [(ngModel)]="cityQuery"
                   [placeholder]="t('settings.citySearchPlaceholder')"
                   autocomplete="off"
                   class="flex-1 min-h-11 px-3 rounded-lg border border-gray-400 text-[14px] outline-none focus:border-gw-green-dark focus:ring-2 focus:ring-gw-green-light" />
            <button type="submit" [disabled]="citySearching() || cityQuery.trim().length < 2"
                    class="min-h-11 px-4 rounded-lg border border-gray-400 text-[14px] font-medium text-gray-800 disabled:opacity-40">
              {{ t('settings.citySearch') }}
            </button>
          </form>

          <div aria-live="polite">
          @if (cityResults().length > 0) {
            <ul class="flex flex-col divide-y divide-gray-100 rounded-lg border border-gray-200">
              @for (c of cityResults(); track c.lat + ',' + c.lng) {
                <li>
                  <button type="button" (click)="pickCity(c)"
                          class="w-full min-h-11 px-3 py-2 text-left text-[14px] text-gray-800 hover:bg-gray-50">
                    {{ cityLabel(c) }}
                  </button>
                </li>
              }
            </ul>
          } @else if (citySearched() && !citySearching()) {
            <p class="text-[13px] text-gray-600">{{ t('settings.cityNoResults') }}</p>
          }
          </div>
        </div>
      </div>

      <!-- Weather warnings -->
      <div class="mb-5">
        <div class="text-[11px] text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.weatherWarnings') }}</div>
        <div class="bg-white shadow-gw-sm rounded-xl p-4 flex flex-col gap-3">

          <div class="flex items-center gap-3">
            <span class="text-[13px] text-gray-600 flex-1">🥶 {{ t('settings.frostThreshold') }}</span>
            <div class="relative">
              <select [ngModel]="settings.effectiveFrostThreshold()" (ngModelChange)="onFrostChange($event)"
                      class="appearance-none w-20 text-center text-[14px] font-medium text-gw-green-dark bg-white border-[0.5px] border-gw-green-light rounded-lg pl-2 pr-6 py-1.5 outline-none focus:border-gw-green transition-colors cursor-pointer">
                @for (f of frostOptions; track f) {
                  <option [ngValue]="f">{{ f }}°C</option>
                }
              </select>
              <app-icon name="chevron-down" strokeWidth="2"
                        class="w-3 h-3 text-gw-green-dark/60 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          <div class="flex items-center gap-3">
            <span class="text-[13px] text-gray-600 flex-1">🥵 {{ t('settings.heatThreshold') }}</span>
            <div class="relative">
              <select [ngModel]="settings.effectiveHeatThreshold()" (ngModelChange)="onHeatChange($event)"
                      class="appearance-none w-20 text-center text-[14px] font-medium text-gw-green-dark bg-white border-[0.5px] border-gw-green-light rounded-lg pl-2 pr-6 py-1.5 outline-none focus:border-gw-green transition-colors cursor-pointer">
                @for (h of heatOptions; track h) {
                  <option [ngValue]="h">{{ h }}°C</option>
                }
              </select>
              <app-icon name="chevron-down" strokeWidth="2"
                        class="w-3 h-3 text-gw-green-dark/60 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          <div class="flex items-center gap-3">
            <span class="text-[13px] text-gray-600 flex-1">💨 {{ t('settings.windThreshold') }}</span>
            <div class="relative">
              <select [ngModel]="settings.effectiveWindThreshold()" (ngModelChange)="onWindChange($event)"
                      class="appearance-none w-24 text-center text-[14px] font-medium text-gw-green-dark bg-white border-[0.5px] border-gw-green-light rounded-lg pl-2 pr-6 py-1.5 outline-none focus:border-gw-green transition-colors cursor-pointer">
                @for (w of windOptions; track w) {
                  <option [ngValue]="w">{{ w }} m/s</option>
                }
              </select>
              <app-icon name="chevron-down" strokeWidth="2"
                        class="w-3 h-3 text-gw-green-dark/60 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

        </div>
        <div class="flex items-center justify-between mt-2 px-1">
          <p class="text-[11px] text-gw-muted leading-relaxed flex-1">
            {{ t('settings.weatherWarningsHint') }}
          </p>
          <button (click)="resetWeatherThresholds()"
                  class="text-[11px] text-gw-green-dark hover:underline ml-3 shrink-0">
            {{ t('settings.resetTo') }}
          </button>
        </div>
      </div>

      <!-- Smart tips -->
      @if (auth.isSuperuser()) {
      <div class="mb-5">
        <div class="text-[11px] text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.smartTips') }}</div>
        <div class="bg-white shadow-gw-sm rounded-xl overflow-hidden">
          <div class="flex items-center gap-3 p-4 border-b border-gray-100">
            <div class="text-[13px] text-gray-500 flex-1">{{ t('settings.smartTipsEnabled') }}</div>
            <input type="checkbox" [checked]="settings.effectiveSmartTipsEnabled()"
                   (change)="onSmartTipsEnabledChange(!settings.effectiveSmartTipsEnabled())"
                   class="w-5 h-5 accent-gw-green cursor-pointer" />
          </div>
          <div class="flex items-center gap-3 p-4 border-b border-gray-100">
            <div class="text-[13px] text-gray-500 flex-1">🌅 {{ t('settings.morningTipTime') }}</div>
            <input type="time" [ngModel]="settings.effectiveMorningTipTime()"
                   (ngModelChange)="onMorningTipTimeChange($event)"
                   [disabled]="!settings.effectiveSmartTipsEnabled()"
                   class="text-[13px] text-gray-800 shadow-gw-sm rounded-lg px-2 py-1 outline-none focus:border-gw-green transition-colors disabled:opacity-40" />
          </div>
          <div class="flex items-center gap-3 p-4">
            <div class="text-[13px] text-gray-500 flex-1">🌇 {{ t('settings.eveningTipTime') }}</div>
            <input type="time" [ngModel]="settings.effectiveEveningTipTime()"
                   (ngModelChange)="onEveningTipTimeChange($event)"
                   [disabled]="!settings.effectiveSmartTipsEnabled()"
                   class="text-[13px] text-gray-800 shadow-gw-sm rounded-lg px-2 py-1 outline-none focus:border-gw-green transition-colors disabled:opacity-40" />
          </div>
        </div>
        <p class="text-[11px] text-gw-muted leading-relaxed mt-2 px-1">{{ t('settings.smartTipsHint') }}</p>
      </div>
      }

      }

      @if (activeTab() === 'account') {
      <!-- About -->
      <div>
        <div class="text-[11px] text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.about') }}</div>
        <div class="bg-white shadow-gw-sm rounded-xl overflow-hidden">
          <div class="flex items-center gap-3 p-4 border-b border-gray-100">
            <div class="text-[13px] text-gray-500 flex-1">{{ t('settings.app') }}</div>
            <div class="text-[13px] text-gray-800">GrowWatch</div>
          </div>
          <div class="flex items-center gap-3 p-4">
            <div class="text-[13px] text-gray-500 flex-1">{{ t('settings.version') }}</div>
            <div class="text-[13px] text-gray-800">0.1.0</div>
          </div>
        </div>
      </div>

      <!-- Help & legal -->
      <div class="mt-5">
        <div class="text-[11px] text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.helpLegal') }}</div>
        <div class="bg-white shadow-gw-sm rounded-xl overflow-hidden">
          <a routerLink="/privacy"
             class="flex items-center gap-3 p-4 min-h-11 border-b border-gray-100 hover:bg-gray-50 transition-colors">
            <span class="flex-1 text-[14px] text-gray-800">{{ t('settings.privacyPolicy') }}</span>
            <app-icon name="chevron-right" class="w-4 h-4 text-gw-muted" />
          </a>
          <a routerLink="/terms"
             class="flex items-center gap-3 p-4 min-h-11 border-b border-gray-100 hover:bg-gray-50 transition-colors">
            <span class="flex-1 text-[14px] text-gray-800">{{ t('settings.terms') }}</span>
            <app-icon name="chevron-right" class="w-4 h-4 text-gw-muted" />
          </a>
          <a href="mailto:sergiiliuk@gmail.com"
             class="flex items-center gap-3 p-4 min-h-11 hover:bg-gray-50 transition-colors">
            <span class="flex-1 text-[14px] text-gray-800">{{ t('settings.contact') }}</span>
            <span class="text-[13px] text-gw-muted min-w-0 truncate">sergiiliuk&#64;gmail.com</span>
          </a>
        </div>
      </div>

      <!-- Account -->
      <div class="mt-5 lg:hidden">
        <div class="text-[11px] text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.account') }}</div>
        <button (click)="logout()"
                class="w-full bg-white shadow-gw-sm rounded-xl p-4 flex items-center gap-3 hover:border-red-200 transition-colors">
          <div class="w-8 h-8 rounded-full bg-red-50 flex items-center justify-center shrink-0">
            <app-icon name="logout" class="w-4 h-4 text-gw-red-dark" />
          </div>
          <div class="flex-1 text-left">
            <div class="text-[14px] font-medium text-gw-red-dark">{{ t('nav.logout') }}</div>
            <div class="text-[11px] text-gw-muted mt-0.5">{{ userEmail() }}</div>
          </div>
        </button>
      </div>


      }

      @if (activeTab() === 'prefs') {
      @if (auth.isSuperuser()) {
      <!-- Debug info (superusers only) -->
      <div class="mt-5">
        <div class="text-[11px] text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.debug') }}</div>
        <div class="bg-white shadow-gw-sm rounded-xl overflow-hidden">
          <div class="flex items-center gap-3 p-4" [class.border-b]="showDebug" [class.border-gray-100]="showDebug">
            <div class="text-[14px] font-medium text-gray-800 flex-1">{{ t('settings.debug') }}</div>
            <button (click)="toggleDebug()"
                    class="w-10 h-6 rounded-full transition-colors relative shrink-0"
                    [class]="showDebug ? 'bg-gw-green' : 'bg-gray-200'">
              <div class="absolute top-1 w-4 h-4 rounded-full bg-white transition-all"
                   [class]="showDebug ? 'left-5' : 'left-1'"></div>
            </button>
          </div>
          @if (showDebug) {
            <div class="font-mono text-[11px]">
              <div class="flex items-start gap-3 p-3 border-b border-gray-100">
                <span class="text-gw-muted w-16 shrink-0">{{ t('settings.userId') }}</span>
                <span class="text-gray-700 break-all flex-1">{{ userId() || '—' }}</span>
                <button (click)="copy(userId())" class="text-gw-green-dark hover:underline shrink-0">{{ t('settings.copy') }}</button>
              </div>
              <div class="flex items-start gap-3 p-3 border-b border-gray-100">
                <span class="text-gw-muted w-16 shrink-0">{{ t('settings.email') }}</span>
                <span class="text-gray-700 break-all flex-1">{{ userEmail() || '—' }}</span>
              </div>
              <div class="flex items-start gap-3 p-3">
                <span class="text-gw-muted w-16 shrink-0">{{ t('settings.role') }}</span>
                <span class="text-gray-700 break-all flex-1">{{ userRole() || '—' }}</span>
              </div>
            </div>
          }
        </div>
      </div>
      }

      }

      @if (activeTab() === 'account') {
      <!-- Privacy — data export (GDPR Art. 20). Hidden for demo accounts. -->
      @if (!auth.isDemo()) {
        <div class="mt-6">
          <div class="text-[11px] text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.privacy') }}</div>
          <div class="bg-white shadow-gw-sm rounded-2xl p-4 flex items-start gap-3">
            <div class="flex-1">
              <div class="text-[13px] font-medium text-gray-800">{{ t('settings.exportData') }}</div>
              <p class="text-[12px] text-gray-500 mt-0.5 leading-relaxed">{{ t('settings.exportDataDescription') }}</p>
              @if (exportError()) {
                <p class="text-[12px] text-gw-red-dark mt-1.5">{{ t(exportError()!) }}</p>
              }
            </div>
            <button type="button" (click)="downloadExport()"
                    [disabled]="exporting()"
                    class="shrink-0 text-[12px] font-medium text-gw-green-dark border-[0.5px] border-gw-green-light px-3 py-1.5 rounded-md hover:bg-gw-green-light/40 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
              {{ exporting() ? t('settings.exporting') : t('settings.download') }}
            </button>
          </div>
        </div>
      }

      <!-- Danger zone — permanent account deletion. Hidden for demo accounts. -->
      @if (!auth.isDemo()) {
        <div class="mt-6">
          <div class="text-[11px] text-gw-red-dark mb-2 font-medium uppercase tracking-wide">{{ t('settings.dangerZone') }}</div>
          <div class="bg-white border-[0.5px] border-red-200 rounded-2xl p-4 flex items-start gap-3">
            <div class="flex-1">
              <div class="text-[13px] font-medium text-gray-800">{{ t('settings.deleteAccount') }}</div>
              <p class="text-[12px] text-gray-500 mt-0.5 leading-relaxed">{{ t('settings.deleteAccountDescription') }}</p>
            </div>
            <button type="button" (click)="openDeleteAccount()"
                    class="shrink-0 text-[12px] font-medium text-gw-red-dark border-[0.5px] border-red-200 px-3 py-1.5 rounded-md hover:bg-red-50 transition-colors">
              {{ t('settings.deleteAccount') }}
            </button>
          </div>
        </div>
      }
      }

      <app-dialog [open]="deleteAccountOpen()" [title]="t('settings.deleteAccountTitle')" (closed)="cancelDeleteAccount()">
        @if (accountTypeError()) {
          <app-load-error (retry)="loadAccountType()" />
        } @else if (hasPassword() === null) {
          <p class="text-[13px] text-gray-600 py-4">{{ t('common.loading') }}</p>
        } @else if (hasPassword() === true) {
          <p class="text-[13px] text-gray-600 leading-relaxed mb-4">{{ t('settings.deleteAccountBody') }}</p>
          <label for="delete-confirm" class="block text-[12px] font-medium text-gray-700 mb-1.5">{{ t('settings.confirmPassword') }}</label>
          <input id="delete-confirm" #deleteInput autofocus type="password"
                 [(ngModel)]="deleteConfirm"
                 autocomplete="current-password"
                 class="w-full px-3 py-2 rounded-lg border border-gray-400 text-[14px] outline-none focus:border-gw-red-dark focus:ring-2 focus:ring-red-200 transition-colors mb-1" />
        } @else {
          <p class="text-[13px] text-gray-600 leading-relaxed mb-4">{{ t('settings.deleteAccountBodyNoPassword') }}</p>
          <label for="delete-confirm" class="block text-[12px] font-medium text-gray-700 mb-1.5">{{ t('settings.confirmEmail') }}</label>
          <input id="delete-confirm" #deleteInput autofocus type="email" inputmode="email"
                 [(ngModel)]="deleteConfirm"
                 [placeholder]="auth.user()?.email ?? ''"
                 autocomplete="off" autocapitalize="off"
                 class="w-full px-3 py-2 rounded-lg border border-gray-400 text-[14px] outline-none focus:border-gw-red-dark focus:ring-2 focus:ring-red-200 transition-colors mb-1" />
        }
        @if (deleteError()) {
          <p class="text-[12px] text-gw-red-dark mt-2">{{ deleteError() }}</p>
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
      const msg = String(err?.message ?? '');
      this.exportError.set(msg.startsWith('account.') ? msg : 'settings.exportFailed');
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
      const msg = String(err?.message ?? '');
      const key = msg.startsWith('auth.') || msg.startsWith('account.') ? msg : 'settings.deleteAccountFailed';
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

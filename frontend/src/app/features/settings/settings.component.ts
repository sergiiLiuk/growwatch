import { Component, ElementRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FieldComponent } from '../../shared/components/field/field.component';
import { InputDirective } from '../../shared/components/field/input.directive';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { toSignal } from '@angular/core/rxjs-interop';
import { ToastService } from '../../core/services/toast.service';
import { PushService, pushResultMessage } from '../../core/services/push.service';
import { AuthService } from '../../core/services/auth.service';
import { UserSettingsService } from '../../core/services/user-settings.service';
import { FeedbackService } from '../../core/services/feedback.service';
import { STORAGE_KEYS } from '../../core/constants/storage-keys';
import { IconComponent } from '../../shared/components/atoms/icon.component';
import { SwitchComponent } from '../../shared/components/switch/switch.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { DialogComponent } from '../../shared/components/dialog/dialog.component';
import { environment } from '../../../environments/environment';
import { SettingsRowComponent } from './settings-row.component';
import { LOCALE_OPTIONS } from './settings-options';
import { InstallService } from '../../core/services/install.service';

/**
 * Settings: a short list. Rows open sub-pages (Account & privacy, Language,
 * Garden location, Weather thresholds, Smart tips, Pro, Help & legal, About);
 * Send feedback opens the feedback dialog;
 * the push and weather-warning switches act in place.
 */
@Component({
  selector: 'app-settings',
  imports: [FormsModule, FieldComponent, InputDirective, TranslocoDirective, IconComponent, SwitchComponent, PageHeaderComponent, DialogComponent, SettingsRowComponent],
  template: `
    <div class="gw-page" *transloco="let t">

      <app-page-header [title]="t('settings.title')" />

      <!-- Your preferences -->
      <section class="mb-5" aria-labelledby="settings-prefs">
        <h2 id="settings-prefs" class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.sectionPrefs') }}</h2>
        <div class="bg-white shadow-gw-sm rounded-2xl overflow-hidden divide-y divide-gw-border">
          <!-- Your name: edited in place in a small dialog -->
          <button #nameRow type="button" (click)="openName()" data-testid="name-row"
                  class="w-full flex items-center gap-3 px-4 py-3 min-h-14 text-left hover:bg-gw-surface-muted transition-colors">
            <span class="text-title leading-none w-6 text-center shrink-0" aria-hidden="true">👋</span>
            <span class="flex-1 min-w-0">
              <span class="block text-body text-gw-text">{{ t('settings.yourName') }}</span>
              <span class="block text-small text-gw-muted truncate">{{ t('settings.yourNameSub') }}</span>
            </span>
            <span class="text-small text-gw-muted shrink-0 truncate max-w-40">{{ settings.name()?.trim() || t('settings.nameNotSet') }}</span>
            <app-icon name="pencil" class="w-4 h-4 text-gw-muted shrink-0" />
          </button>
          <app-settings-row link="/settings/account" icon="👤" [label]="t('settings.accountPrivacy')" [sub]="t('settings.accountPrivacySub')" />
          <app-settings-row link="/settings/language" icon="🌐" [label]="t('settings.language')" [value]="languageLabel()" />
          <app-settings-row link="/settings/location" icon="📍" [label]="t('settings.location')"
                            [value]="settings.location() ? (settings.location()?.city || t('settings.yourLocation')) : t('settings.locationNotSet')" />
        </div>
      </section>

      <!-- Care & reminders -->
      <section class="mb-5" aria-labelledby="settings-care">
        <h2 id="settings-care" class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.sectionCare') }}</h2>
        <div class="bg-white shadow-gw-sm rounded-2xl overflow-hidden divide-y divide-gw-border">
          <div>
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
          <div class="p-4">
            <app-switch label="settings.smartAlerts" description="settings.smartAlertsDescription"
                        [checked]="settings.effectiveAlertsEnabled()"
                        (toggled)="settings.setAlertsEnabled($event)" />
          </div>
          <app-settings-row link="/settings/thresholds" icon="🌡️" [label]="t('settings.thresholds')"
                            [sub]="t('settings.thresholdsSummary', { frost: settings.effectiveFrostThreshold(), heat: settings.effectiveHeatThreshold(), wind: settings.effectiveWindThreshold() })" />
          @if (auth.hasFeature('ai')) {
            <app-settings-row link="/settings/smart-tips" icon="✨" [label]="t('settings.smartTips')" [sub]="t('settings.smartTipsSub')" />
          }
        </div>
      </section>

      <!-- Help & app -->
      <section class="mb-5" aria-labelledby="settings-help">
        <h2 id="settings-help" class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.sectionHelp') }}</h2>
        <div class="bg-white shadow-gw-sm rounded-2xl overflow-hidden divide-y divide-gw-border">
          <button type="button" (click)="feedback.open()" data-testid="feedback-row"
                  class="w-full flex items-center gap-3 px-4 py-3 min-h-14 text-left hover:bg-gw-surface-muted transition-colors">
            <span class="text-title leading-none w-6 text-center shrink-0" aria-hidden="true">💬</span>
            <span class="flex-1 min-w-0">
              <span class="block text-body text-gw-text">{{ t('feedback.settingsRow') }}</span>
              <span class="block text-small text-gw-muted truncate">{{ t('feedback.settingsRowSub') }}</span>
            </span>
            <app-icon name="chevron-right" class="w-4 h-4 text-gw-muted shrink-0" />
          </button>
          <app-settings-row link="/settings/pro" icon="⭐" [label]="t('settings.proRow')" [sub]="t('settings.proSub')" />
          @if (install.settingsMode()) {
            <button type="button" (click)="installApp()" data-testid="settings-install"
                    class="w-full min-h-14 px-4 py-3 flex items-center gap-3 text-left hover:bg-gw-surface-muted transition-colors">
              <span class="text-title leading-none shrink-0" aria-hidden="true">📲</span>
              <span class="flex-1 min-w-0">
                <span class="block text-body text-gw-text">{{ t('install.settingsRow') }}</span>
                <span class="block text-small text-gw-muted truncate">{{ t('install.settingsSub') }}</span>
              </span>
              <app-icon name="chevron-right" class="w-4 h-4 text-gw-muted shrink-0" />
            </button>
          }
          <app-settings-row link="/settings/help" icon="❓" [label]="t('settings.helpLegal')" />
          <app-settings-row link="/settings/about" icon="ℹ️" [label]="t('settings.aboutApp')" [value]="appVersion" />
        </div>
      </section>

      <!-- Log out (phone; the desktop sidebar has its own): one quiet row. -->
      <div class="mt-5 lg:hidden flex items-center gap-3">
        <p class="flex-1 min-w-0 text-small text-gw-muted truncate">{{ t('settings.signedInAs', { email: userEmail() }) }}</p>
        <button type="button" (click)="logout()" class="btn-text shrink-0 inline-flex items-center gap-2 text-gw-red-dark">
          <app-icon name="logout" class="w-4 h-4" />
          {{ t('nav.logout') }}
        </button>
      </div>

      <app-dialog [open]="nameOpen()" [title]="t('settings.yourName')" [returnFocus]="nameRowEl()" (closed)="closeName()">
        <form id="name-form" (ngSubmit)="saveName()">
          <app-field label="settings.displayName" hint="settings.displayNameHint">
            <input id="display-name" gwInput type="text" name="displayName" maxlength="40" autofocus
                   [(ngModel)]="nameDraft" [placeholder]="t('settings.displayNamePlaceholder')" />
          </app-field>
        </form>
        <div dialog-actions class="gw-actions">
          <button type="submit" form="name-form" [disabled]="savingName()" class="btn-primary">{{ t('common.save') }}</button>
          <button type="button" (click)="closeName()" [disabled]="savingName()" class="btn-secondary">{{ t('settings.cancel') }}</button>
        </div>
      </app-dialog>

      <!-- How to install when there is no install button to press (iPhone, or a browser without the offer) -->
      <app-dialog [open]="installHelpOpen()" [title]="t('install.title')" (closed)="installHelpOpen.set(false)">
        <p class="text-body text-gw-text">{{ t(install.settingsMode() === 'ios' ? 'install.ios' : 'install.menu') }}</p>
        <div dialog-actions class="gw-actions">
          <button type="button" (click)="installHelpOpen.set(false)" class="btn-primary">{{ t('common.dismiss') }}</button>
        </div>
      </app-dialog>

      <app-dialog [open]="disableConfirmOpen()" [title]="t('settings.disablePushTitle')" [subtitle]="t('settings.disablePushBody')"
                  (closed)="cancelDisablePush()">
        <div dialog-actions class="gw-actions">
          <button type="button" (click)="confirmDisablePush()" [disabled]="disabling()" class="btn-primary">
            {{ disabling() ? t('settings.disabling') : t('settings.disablePushConfirm') }}
          </button>
          <button type="button" (click)="cancelDisablePush()" [disabled]="disabling()" class="btn-secondary">
            {{ t('settings.cancel') }}
          </button>
        </div>
      </app-dialog>

    </div>
  `,
})
export class SettingsComponent implements OnInit {
  readonly auth = inject(AuthService);
  readonly settings = inject(UserSettingsService);
  readonly push = inject(PushService);
  readonly feedback = inject(FeedbackService);
  private toast = inject(ToastService);
  private transloco = inject(TranslocoService);
  private lang = toSignal(this.transloco.langChanges$, { initialValue: this.transloco.getActiveLang() });

  /** "1.0.0 (0ae727f)" in production builds; set by scripts/set-env.js. */
  protected readonly appVersion = environment.appVersion;

  readonly languageLabel = computed(() => {
    this.lang();
    const code = this.settings.effectiveLocale();
    return LOCALE_OPTIONS.find(l => l.code === code)?.label ?? code;
  });

  userEmail = () => this.auth.user()?.email ?? '';

  // Your name (the Home greeting), edited in a dialog
  private readonly nameRow = viewChild<ElementRef<HTMLButtonElement>>('nameRow');
  nameRowEl = () => this.nameRow()?.nativeElement ?? null;
  nameOpen = signal(false);
  savingName = signal(false);
  nameDraft = '';

  openName() {
    this.nameDraft = this.settings.name() ?? '';
    this.nameOpen.set(true);
  }

  closeName() {
    if (this.savingName()) return;
    this.nameOpen.set(false);
  }

  /** Empty clears the name (the greeting then has none). */
  async saveName() {
    if (this.savingName()) return;
    const trimmed = this.nameDraft.trim();
    const next = trimmed.length > 0 ? trimmed.slice(0, 40) : null;
    if (next !== (this.settings.name() ?? null)) {
      this.savingName.set(true);
      const ok = await this.settings.setName(next);
      this.savingName.set(false);
      if (!ok) return; // stays open; setName already showed "Couldn't save"
    }
    this.nameOpen.set(false);
  }

  // Push notifications (this device)
  pushBusy = signal(false);
  /** Why the last attempt to turn push on did not work (translation key), shown under the switch. */
  pushMessage = signal<string | null>(null);
  disableConfirmOpen = signal(false);
  disabling = signal(false);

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

  ngOnInit() {
    // Stale localStorage cleanup: these fields now live in the DB.
    if (localStorage.getItem(STORAGE_KEYS.SETTINGS)) localStorage.removeItem(STORAGE_KEYS.SETTINGS);
    if (this.push.isSupported() && !this.push.enabled()) void this.push.prepare();
  }

  logout() { this.auth.logout(); }

  readonly install = inject(InstallService);
  installHelpOpen = signal(false);

  installApp() {
    if (this.install.settingsMode() === 'prompt') void this.install.install();
    else this.installHelpOpen.set(true);
  }
}

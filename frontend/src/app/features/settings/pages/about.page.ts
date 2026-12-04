import { Component, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { environment } from '../../../../environments/environment';
import { STORAGE_KEYS } from '../../../core/constants/storage-keys';
import { AuthService } from '../../../core/services/auth.service';
import { SwitchComponent } from '../../../shared/components/switch/switch.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';

/** Settings › About GrowWatch: app name and version; debug details for superusers. */
@Component({
  selector: 'app-settings-about',
  imports: [TranslocoDirective, SwitchComponent, PageHeaderComponent],
  template: `
    <div class="gw-page" *transloco="let t">
      <app-page-header [title]="t('settings.aboutApp')" backFallback="/settings" />

      <div class="bg-white shadow-gw-sm rounded-2xl overflow-hidden divide-y divide-gw-border">
        <div class="flex items-center gap-3 p-4">
          <div class="text-small text-gw-muted flex-1">{{ t('settings.app') }}</div>
          <div class="text-small text-gw-text">GrowWatch</div>
        </div>
        <div class="flex items-center gap-3 p-4">
          <div class="text-small text-gw-muted flex-1">{{ t('settings.version') }}</div>
          <div class="text-small text-gw-text">{{ appVersion }}</div>
        </div>
      </div>

      @if (auth.isSuperuser()) {
        <!-- Debug info (superusers only) -->
        <div class="mt-5">
          <div class="text-caption text-gw-muted mb-2 font-medium uppercase tracking-wide">{{ t('settings.debug') }}</div>
          <div class="bg-white shadow-gw-sm rounded-2xl overflow-hidden">
            <div class="p-4" [class.border-b]="showDebug()" [class.border-gw-border]="showDebug()">
              <app-switch label="settings.debug" [checked]="showDebug()" (toggled)="toggleDebug()" />
            </div>
            @if (showDebug()) {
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
    </div>
  `,
})
export class SettingsAboutPage {
  readonly auth = inject(AuthService);
  /** "1.0.0 (0ae727f)" in production builds; set by scripts/set-env.js. */
  protected readonly appVersion = environment.appVersion;

  userEmail = () => this.auth.user()?.email ?? '';
  userId = () => this.auth.user()?.userId ?? '';
  userRole = () => this.auth.user()?.role ?? '';

  // showDebug stays in localStorage: purely client-only UI state (per device/browser).
  showDebug = signal(localStorage.getItem(STORAGE_KEYS.DEBUG) === '1');

  toggleDebug() {
    this.showDebug.update(v => !v);
    localStorage.setItem(STORAGE_KEYS.DEBUG, this.showDebug() ? '1' : '0');
  }

  async copy(value: string) {
    if (!value) return;
    try { await navigator.clipboard.writeText(value); } catch {}
  }
}

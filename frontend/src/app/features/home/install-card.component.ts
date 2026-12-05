import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { InstallService } from '../../core/services/install.service';
import { UsageService } from '../../core/services/usage.service';

/** Home: "Get the app on your phone". An Install button on Android, the Share steps on iPhone. */
@Component({
  selector: 'app-install-card',
  imports: [TranslocoDirective],
  template: `
    @if (install.mode(); as mode) {
      <div *transloco="let t" class="mb-5 bg-white shadow-gw-sm rounded-2xl p-5 flex items-start gap-4" data-testid="install-card">
        <div class="w-10 h-10 rounded-full bg-gw-green-light flex items-center justify-center shrink-0 text-title" aria-hidden="true">📲</div>
        <div class="flex-1 min-w-0">
          <p class="font-h2 text-gw-green-dark">{{ t('install.title') }}</p>
          <p class="font-body text-gw-muted mt-1">{{ t('install.body') }}</p>
          @if (mode === 'ios') {
            <p class="font-body text-gw-text mt-2" data-testid="install-ios">{{ t('install.ios') }}</p>
          }
          <div class="flex flex-wrap items-center gap-2 mt-3">
            @if (mode === 'prompt') {
              <button type="button" class="btn-primary" data-testid="install-button" (click)="add()">{{ t('install.button') }}</button>
            }
            <button type="button" class="btn-text" data-testid="install-dismiss" (click)="later()">{{ t('home.setReminderLater') }}</button>
          </div>
        </div>
      </div>
    }
  `,
})
export class InstallCardComponent {
  readonly install = inject(InstallService);
  private usage = inject(UsageService);

  add() {
    this.usage.track('home.installTap');
    void this.install.install();
  }

  later() {
    this.usage.track('home.installDismiss');
    this.install.dismiss();
  }
}

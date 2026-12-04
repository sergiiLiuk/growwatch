import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { UserSettingsService } from '../../../core/services/user-settings.service';
import { IconComponent } from '../../../shared/components/atoms/icon.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { LOCALE_OPTIONS } from '../settings-options';

/** Settings › Language. */
@Component({
  selector: 'app-settings-language',
  imports: [TranslocoDirective, IconComponent, PageHeaderComponent],
  template: `
    <div class="gw-page" *transloco="let t">
      <app-page-header [title]="t('settings.language')" backFallback="/settings" />
      <div class="bg-white shadow-gw-sm rounded-2xl overflow-hidden divide-y divide-gw-border" role="radiogroup" [attr.aria-label]="t('settings.language')">
        @for (loc of localeOptions; track loc.code) {
          <button type="button" role="radio" [attr.aria-checked]="settings.effectiveLocale() === loc.code" (click)="settings.setLocale(loc.code)"
                  class="w-full min-h-14 flex items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-gw-surface-muted">
            <span class="text-title leading-none" aria-hidden="true">{{ loc.flag }}</span>
            <span class="flex-1 text-body font-medium text-gw-text">{{ loc.label }}</span>
            @if (settings.effectiveLocale() === loc.code) {
              <app-icon name="check" class="w-4 h-4 text-gw-green-dark" />
            }
          </button>
        }
      </div>
    </div>
  `,
})
export class SettingsLanguagePage {
  readonly settings = inject(UserSettingsService);
  readonly localeOptions = LOCALE_OPTIONS;
}

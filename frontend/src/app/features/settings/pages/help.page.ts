import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { IconComponent } from '../../../shared/components/atoms/icon.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';

/** Settings › Help & legal: privacy policy, terms and the contact address. */
@Component({
  selector: 'app-settings-help',
  imports: [RouterLink, TranslocoDirective, IconComponent, PageHeaderComponent],
  template: `
    <div class="gw-page" *transloco="let t">
      <app-page-header [title]="t('settings.helpLegal')" backFallback="/settings" />
      <div class="bg-white shadow-gw-sm rounded-2xl overflow-hidden divide-y divide-gw-border">
        <a routerLink="/privacy" class="flex items-center gap-3 px-4 py-3 min-h-14 hover:bg-gw-surface-muted transition-colors">
          <span class="flex-1 text-body text-gw-text">{{ t('settings.privacyPolicy') }}</span>
          <app-icon name="chevron-right" class="w-4 h-4 text-gw-muted" />
        </a>
        <a routerLink="/terms" class="flex items-center gap-3 px-4 py-3 min-h-14 hover:bg-gw-surface-muted transition-colors">
          <span class="flex-1 text-body text-gw-text">{{ t('settings.terms') }}</span>
          <app-icon name="chevron-right" class="w-4 h-4 text-gw-muted" />
        </a>
        <a href="mailto:support@growwatch.dk" class="flex items-center gap-3 px-4 py-3 min-h-14 hover:bg-gw-surface-muted transition-colors">
          <span class="flex-1 text-body text-gw-text">{{ t('settings.contact') }}</span>
          <span class="text-small text-gw-muted min-w-0 truncate">support&#64;growwatch.dk</span>
        </a>
      </div>
    </div>
  `,
})
export class SettingsHelpPage { }

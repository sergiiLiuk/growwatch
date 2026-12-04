import { Component } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { ProCardComponent } from '../pro-card.component';

/** Settings › GrowWatch Pro: what Pro will add, and the waitlist. */
@Component({
  selector: 'app-settings-pro',
  imports: [TranslocoDirective, PageHeaderComponent, ProCardComponent],
  template: `
    <div class="gw-page" *transloco="let t">
      <app-page-header [title]="t('settings.proRow')" backFallback="/settings" />
      <app-pro-card />
    </div>
  `,
})
export class SettingsProPage {}

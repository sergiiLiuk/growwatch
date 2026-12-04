import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { AuthService } from '../../../core/services/auth.service';
import { UserSettingsService } from '../../../core/services/user-settings.service';
import { InputDirective } from '../../../shared/components/field/input.directive';
import { SwitchComponent } from '../../../shared/components/switch/switch.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';

const time = (value: string | null) => (typeof value === 'string' && /^\d{2}:\d{2}$/.test(value) ? value : null);

/** Settings › Smart tips (accounts with the ai feature): on/off and the morning and evening times. */
@Component({
  selector: 'app-settings-smart-tips',
  imports: [FormsModule, TranslocoDirective, InputDirective, SwitchComponent, PageHeaderComponent],
  template: `
    <div class="gw-page" *transloco="let t">
      <app-page-header [title]="t('settings.smartTips')" backFallback="/settings" />

      @if (auth.hasFeature('ai')) {
        <div class="bg-white shadow-gw-sm rounded-2xl overflow-hidden">
          <div class="p-4 border-b border-gw-border">
            <app-switch label="settings.smartTipsEnabled"
                        [checked]="settings.effectiveSmartTipsEnabled()"
                        (toggled)="settings.setSmartTipsEnabled($event)" />
          </div>
          <div class="flex items-center gap-3 p-4 border-b border-gw-border">
            <label for="morning-tip-time" class="text-small text-gw-muted flex-1"><span aria-hidden="true">🌅</span> {{ t('settings.morningTipTime') }}</label>
            <input id="morning-tip-time" gwInput="inline" type="time" [ngModel]="settings.effectiveMorningTipTime()"
                   (ngModelChange)="settings.setMorningTipTime(time($event))"
                   [disabled]="!settings.effectiveSmartTipsEnabled()" />
          </div>
          <div class="flex items-center gap-3 p-4">
            <label for="evening-tip-time" class="text-small text-gw-muted flex-1"><span aria-hidden="true">🌇</span> {{ t('settings.eveningTipTime') }}</label>
            <input id="evening-tip-time" gwInput="inline" type="time" [ngModel]="settings.effectiveEveningTipTime()"
                   (ngModelChange)="settings.setEveningTipTime(time($event))"
                   [disabled]="!settings.effectiveSmartTipsEnabled()" />
          </div>
        </div>
        <p class="text-caption text-gw-muted mt-2 px-1">{{ t('settings.smartTipsHint') }}</p>
      } @else {
        <p class="text-small text-gw-muted">{{ t('settings.smartTipsUnavailable') }}</p>
      }
    </div>
  `,
})
export class SettingsSmartTipsPage {
  readonly auth = inject(AuthService);
  readonly settings = inject(UserSettingsService);
  readonly time = time;
}

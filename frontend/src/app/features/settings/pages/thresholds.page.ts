import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { UserSettingsService } from '../../../core/services/user-settings.service';
import { InputDirective } from '../../../shared/components/field/input.directive';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { FROST_OPTIONS, HEAT_OPTIONS, WIND_OPTIONS } from '../settings-options';

const num = (value: number | null) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** Settings › Weather thresholds: when frost, heat and wind warnings fire. Saved on change. */
@Component({
  selector: 'app-settings-thresholds',
  imports: [FormsModule, TranslocoDirective, InputDirective, PageHeaderComponent],
  template: `
    <div class="gw-page" *transloco="let t">
      <app-page-header [title]="t('settings.thresholds')" backFallback="/settings" />

      <div class="bg-white shadow-gw-sm rounded-2xl p-4 flex flex-col gap-3">
        <div class="flex items-center gap-3">
          <label for="frost-threshold" class="text-small text-gw-text flex-1"><span aria-hidden="true">🥶</span> {{ t('settings.frostThreshold') }}</label>
          <select id="frost-threshold" gwInput="inline" class="w-24"
                  [ngModel]="settings.effectiveFrostThreshold()" (ngModelChange)="settings.setFrostThreshold(num($event))">
            @for (f of frostOptions; track f) {
              <option [ngValue]="f">{{ f }}°C</option>
            }
          </select>
        </div>

        <div class="flex items-center gap-3">
          <label for="heat-threshold" class="text-small text-gw-text flex-1"><span aria-hidden="true">🥵</span> {{ t('settings.heatThreshold') }}</label>
          <select id="heat-threshold" gwInput="inline" class="w-24"
                  [ngModel]="settings.effectiveHeatThreshold()" (ngModelChange)="settings.setHeatThreshold(num($event))">
            @for (h of heatOptions; track h) {
              <option [ngValue]="h">{{ h }}°C</option>
            }
          </select>
        </div>

        <div class="flex items-center gap-3">
          <label for="wind-threshold" class="text-small text-gw-text flex-1"><span aria-hidden="true">💨</span> {{ t('settings.windThreshold') }}</label>
          <select id="wind-threshold" gwInput="inline" class="w-28"
                  [ngModel]="settings.effectiveWindThreshold()" (ngModelChange)="settings.setWindThreshold(num($event))">
            @for (w of windOptions; track w) {
              <option [ngValue]="w">{{ w }} m/s</option>
            }
          </select>
        </div>
      </div>
      <div class="flex items-center justify-between mt-2 px-1">
        <p class="text-caption text-gw-muted flex-1">{{ t('settings.weatherWarningsHint') }}</p>
        <button type="button" (click)="settings.resetWeatherThresholds()" class="btn-text ml-3 shrink-0">
          {{ t('settings.resetTo') }}
        </button>
      </div>
    </div>
  `,
})
export class SettingsThresholdsPage {
  readonly settings = inject(UserSettingsService);
  readonly frostOptions = FROST_OPTIONS;
  readonly heatOptions = HEAT_OPTIONS;
  readonly windOptions = WIND_OPTIONS;
  readonly num = num;
}

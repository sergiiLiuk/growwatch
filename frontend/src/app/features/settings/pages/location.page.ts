import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { ToastService } from '../../../core/services/toast.service';
import { UserSettingsService } from '../../../core/services/user-settings.service';
import { WeatherService } from '../../../core/services/weather.service';
import { CityResult, cityLabel } from '../../../core/utils/location';
import { FieldComponent } from '../../../shared/components/field/field.component';
import { InputDirective } from '../../../shared/components/field/input.directive';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';

/** Settings › Garden location: use the device location or search for a town. */
@Component({
  selector: 'app-settings-location',
  imports: [FormsModule, TranslocoDirective, FieldComponent, InputDirective, PageHeaderComponent],
  template: `
    <div class="gw-page" *transloco="let t">
      <app-page-header [title]="t('settings.location')" backFallback="/settings" />

      <div class="bg-white shadow-gw-sm rounded-2xl p-4 flex flex-col gap-3">
        <div>
          <div class="text-body font-medium text-gw-text">
            <span aria-hidden="true">📍</span> {{ settings.location() ? (settings.location()?.city || t('settings.yourLocation')) : t('settings.locationNotSet') }}
          </div>
          <div class="text-small text-gw-muted mt-0.5">{{ t('settings.locationHint') }}</div>
        </div>

        <button type="button" (click)="useMyLocation()" [disabled]="locating()" class="btn-primary w-full">
          {{ locating() ? t('settings.locating') : t('settings.useMyLocation') }}
        </button>
        @if (locationError(); as err) {
          <p class="text-small text-gw-red-dark" role="alert">{{ err === 'denied' ? t('settings.locationDenied') : t('settings.locationUnavailable') }}</p>
        }

        <form class="flex gap-2 items-end" (ngSubmit)="searchCity()">
          <div class="flex-1 min-w-0">
            <app-field label="settings.cityLabel">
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
  `,
})
export class SettingsLocationPage {
  readonly settings = inject(UserSettingsService);
  private weather = inject(WeatherService);
  private toast = inject(ToastService);
  private transloco = inject(TranslocoService);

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
}

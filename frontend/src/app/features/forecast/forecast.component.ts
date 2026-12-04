import { Component, OnInit, computed, inject, signal } from '@angular/core';
import dayjs from 'dayjs';
import { RouterLink } from '@angular/router';
import { WeatherService } from '../../core/services/weather.service';
import { UserSettingsService } from '../../core/services/user-settings.service';
import { analyzeForecast, DailyRisk } from '../../core/utils/weather-risk';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LoadingComponent } from '../../shared/components/atoms/loading.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';

interface DayCard {
  date: string;
  headline: string;
  icon: string;
  conditionKey: string;
  tempMin: number;
  tempMax: number;
  windMax: number;
  risk: DailyRisk;
}

@Component({
  selector: 'app-forecast',
  imports: [LoadingComponent, RouterLink, TranslocoDirective, PageHeaderComponent],
  template: `
    <div class="gw-page">
      <ng-container *transloco="let t">

      <app-page-header [title]="t('forecast.title')" [subtitle]="t('forecast.subtitle')" backFallback="/" />

      <div class="mb-6">
        @if (hasLocation()) {
          <p class="text-small text-gw-text">
            <span aria-hidden="true">📍</span> {{ t('forecast.locationFor', { city: cityName() || t('settings.yourLocation') }) }}
            <a routerLink="/settings/location" class="ml-1 underline text-gw-green-dark">{{ t('forecast.changeLocation') }}</a>
          </p>
        }
        @if (settings.loaded() && !alertsOn()) {
          <div class="mt-3 rounded-xl bg-gw-surface-muted px-3 py-2 flex items-center gap-3" data-testid="warnings-off">
            <p class="flex-1 text-small text-gw-muted">{{ t('forecast.warningsOff') }}</p>
            <button type="button" (click)="settings.setAlertsEnabled(true)" class="btn-text shrink-0">{{ t('forecast.turnOnWarnings') }}</button>
          </div>
        }
      </div>

      @if (weather.locationMissing()) {
        <div class="bg-white rounded-2xl p-6 shadow-gw-sm text-center">
          <p class="text-body text-gw-text">{{ t('forecast.locationMissing') }}</p>
          <a routerLink="/settings/location"
             class="btn-primary mt-3">
            {{ t('settings.location') }}
          </a>
        </div>
      } @else if (!settings.loaded() || (weather.forecastLoading() && cards().length === 0)) {
        <app-loading />
      } @else if (cards().length === 0) {
        <div class="bg-white rounded-2xl p-6 shadow-gw-sm text-center">
          <p class="text-small text-gw-muted">{{ t('forecast.noData') }}</p>
        </div>
      } @else {
        <div class="flex flex-col gap-3">
          @for (card of cards(); track card.date) {
            <div class="bg-white rounded-2xl p-4 border-[0.5px]"
                 [class]="cardBorder(card.risk.severity)">
              <div class="flex items-start justify-between mb-2">
                <div>
                  <div class="text-small font-medium text-gw-text">{{ card.headline }}</div>
                  <div class="text-caption text-gw-muted mt-0.5">{{ card.icon }} {{ t(card.conditionKey) }}</div>
                </div>
                <div class="text-right">
                  <div class="text-body font-medium text-gw-text tabular-nums">{{ card.tempMax }}°/{{ card.tempMin }}°</div>
                  <div class="text-caption text-gw-muted tabular-nums">{{ t('forecast.windTo', { wind: card.windMax }) }}</div>
                </div>
              </div>

              @if (alertsOn()) {
              <div class="border-t border-gw-border mt-3 pt-3">
                @if (card.risk.messages.length === 0) {
                  <div class="text-caption text-gw-green-dark">{{ t('forecast.noRisks') }}</div>
                } @else {
                  <div class="flex flex-col gap-3">
                    @for (m of card.risk.messages; track m.type) {
                      <div>
                        <div class="text-small font-medium leading-snug"
                             [class]="m.severity === 'severe' ? 'text-gw-red-dark' : 'text-gw-amber-dark'">
                          {{ m.icon }} {{ riskLabel(m.type) }}
                        </div>
                        <div class="text-caption text-gw-muted mt-1 leading-relaxed">
                          {{ t(m.bodyKey, m.bodyParams) }}
                        </div>
                        <div class="text-caption text-gw-muted mt-1 leading-relaxed">
                          {{ t(m.actionKey) }}
                        </div>
                      </div>
                    }
                  </div>
                }
              </div>
              }
            </div>
          }
        </div>
      }

      </ng-container>
    </div>
  `,
})
export class ForecastComponent implements OnInit {
  weather = inject(WeatherService);
  settings = inject(UserSettingsService);
  private transloco = inject(TranslocoService);
  private localeKey = signal(this.transloco.getActiveLang());

  constructor() {
    this.transloco.langChanges$.subscribe(l => this.localeKey.set(l));
  }

  cityName = computed(() => this.settings.location()?.city ?? null);
  hasLocation = computed(() => !!this.settings.location());
  /** The Weather warnings switch in Settings; off hides the warnings here too (the forecast itself stays). */
  alertsOn = computed(() => this.settings.effectiveAlertsEnabled());

  cards = computed<DayCard[]>(() => {
    this.localeKey();
    const forecast = this.weather.forecast();
    if (!forecast) return [];
    const risks = analyzeForecast(forecast, {
      frost: this.settings.effectiveFrostThreshold(),
      heat: this.settings.effectiveHeatThreshold(),
      wind: this.settings.effectiveWindThreshold(),
    });
    return forecast.map((d, i) => ({
      date: d.date,
      headline: this.headline(d.date, i),
      icon: d.conditionIcon,
      conditionKey: d.conditionKey,
      tempMin: Math.round(d.tempMin),
      tempMax: Math.round(d.tempMax),
      windMax: Math.round(d.windMax),
      // Switched off: no warnings, so no amber/red borders either.
      risk: this.alertsOn() ? risks[i] : { ...risks[i], severity: null, messages: [] },
    }));
  });

  cardBorder(severity: 'warn' | 'severe' | null): string {
    if (severity === 'severe') return 'border-gw-red';
    if (severity === 'warn') return 'border-gw-amber';
    return 'border-gw-border';
  }

  riskLabel(type: 'frost' | 'heat' | 'wind'): string {
    return this.transloco.translate(`forecast.badge.${type}`);
  }

  ngOnInit() {
    // Always refetch: the location may have been changed in Settings since the last visit.
    this.weather.fetchForecast();
  }

  private headline(dateStr: string, index: number): string {
    const dayName = dayjs(dateStr).format('dddd D MMM');
    if (index === 0) return `${this.transloco.translate('forecast.today')} — ${dayName}`;
    if (index === 1) return `${this.transloco.translate('forecast.tomorrow')} — ${dayName}`;
    return dayName;
  }
}

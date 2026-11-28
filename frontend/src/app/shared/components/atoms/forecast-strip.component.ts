import { Component, computed, inject } from '@angular/core';
import dayjs from 'dayjs';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { WeatherService } from '../../../core/services/weather.service';
import { UserSettingsService } from '../../../core/services/user-settings.service';
import { analyzeForecast } from '../../../core/utils/weather-risk';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';

@Component({
  selector: 'app-forecast-strip',
  imports: [RouterLink, TranslocoDirective],
  template: `
    <a routerLink="/forecast" class="block" *transloco="let t">
      <p class="text-caption font-semibold text-gw-muted uppercase tracking-widest mb-3">{{ t('forecast.title') }}</p>
      <div class="grid grid-cols-3 gap-3">
        @for (day of cells(); track day.date) {
          <div class="rounded-2xl p-3 border-[0.5px] flex flex-col items-center text-center transition-all cursor-pointer hover:border-gw-border-strong"
               [class]="cellClass(day.severity)">
            <span class="text-caption font-semibold text-gw-muted uppercase tracking-wide">{{ day.dayLabel }}</span>
            <span class="font-display-md my-1 leading-none">{{ day.icon }}</span>
            <span class="text-caption font-medium text-gw-text tabular-nums">{{ day.tempMax }}°/{{ day.tempMin }}°</span>
            @if (day.badges.length > 0) {
              <div class="flex gap-1 mt-1.5">
                @for (b of day.badges; track b) {
                  <span class="text-body leading-none">{{ b }}</span>
                }
              </div>
            }
          </div>
        }
        @empty {
          @for (i of [0,1,2]; track i) {
            <div class="rounded-2xl p-3 shadow-gw-sm bg-white h-[88px] animate-pulse"></div>
          }
        }
      </div>
    </a>
  `,
})
export class ForecastStripComponent {
  private weather = inject(WeatherService);
  private settings = inject(UserSettingsService);

  private transloco = inject(TranslocoService);
  private lang = toSignal(this.transloco.langChanges$, { initialValue: this.transloco.getActiveLang() });

  cells = computed(() => {
    this.lang();
    const forecast = this.weather.forecast();
    if (!forecast) return [];
    const risks = analyzeForecast(forecast, {
      frost: this.settings.effectiveFrostThreshold(),
      heat: this.settings.effectiveHeatThreshold(),
      wind: this.settings.effectiveWindThreshold(),
    });
    return forecast.map((d, i) => {
      const r = risks[i];
      return {
        date: d.date,
        dayLabel: this.dayLabel(d.date),
        icon: d.conditionIcon,
        tempMax: Math.round(d.tempMax),
        tempMin: Math.round(d.tempMin),
        severity: r.severity,
        badges: r.messages.map(m => m.icon),
      };
    });
  });

  cellClass(severity: 'warn' | 'severe' | null): string {
    if (severity === 'severe') return 'bg-gw-red-light border-gw-red';
    if (severity === 'warn') return 'bg-gw-amber-light border-gw-amber';
    return 'bg-white border-gw-border';
  }

  private dayLabel(dateStr: string): string {
    return dayjs(dateStr).format('ddd');
  }
}

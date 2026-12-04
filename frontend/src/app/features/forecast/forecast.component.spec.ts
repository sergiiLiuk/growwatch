import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForecastComponent } from './forecast.component';
import { WeatherService } from '../../core/services/weather.service';
import { UserSettingsService } from '../../core/services/user-settings.service';

const en = {
  forecast: {
    title: 'Forecast', subtitle: 'Sub', today: 'Today', tomorrow: 'Tomorrow', windTo: 'Wind {{ wind }}', noRisks: 'No risks',
    locationFor: 'For {{city}}', changeLocation: 'Change', warningsOff: 'Weather warnings are off.', turnOnWarnings: 'Turn on',
    badge: { frost: 'Frost', heat: 'Heat', wind: 'Wind' },
    risk: { frostSevere: 'Min {{ min }}', frostWarn: 'Low {{ min }}' }, action: { frost: 'Cover plants' },
  },
};

// A frosty night: -3 °C is below any frost threshold.
const frostyDay = { date: '2026-12-03', weatherCode: 0, conditionKey: 'w.clear', conditionIcon: '☀️', tempMin: -3, tempMax: 4, windMax: 3 };

describe('ForecastComponent and the Weather warnings switch', () => {
  const alerts = signal(true);
  const setAlertsEnabled = vi.fn((v: boolean) => alerts.set(v));

  const render = () => {
    const f = TestBed.createComponent(ForecastComponent);
    f.detectChanges();
    return f;
  };

  beforeEach(async () => {
    alerts.set(true);
    setAlertsEnabled.mockClear();
    await TestBed.configureTestingModule({
      imports: [ForecastComponent, TranslocoTestingModule.forRoot({
        langs: { en }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }, preloadLangs: true,
      })],
      providers: [
        provideRouter([]),
        { provide: WeatherService, useValue: {
          forecast: signal([frostyDay]), forecastLoading: signal(false), locationMissing: signal(false), fetchForecast: vi.fn(),
        } },
        { provide: UserSettingsService, useValue: {
          loaded: signal(true), location: signal({ lat: 1, lng: 2, city: 'Aarhus' }), effectiveAlertsEnabled: alerts, setAlertsEnabled,
          effectiveFrostThreshold: signal(2), effectiveHeatThreshold: signal(32), effectiveWindThreshold: signal(14),
        } },
      ],
    }).compileComponents();
  });

  it('shows the frost warning while warnings are on', () => {
    const el = render().nativeElement as HTMLElement;
    expect(el.textContent).toContain('Frost');
    expect(el.querySelector('[data-testid=warnings-off]')).toBeNull();
  });

  it('hides the warnings when switched off, and Turn on switches them back on', () => {
    alerts.set(false);
    const f = render();
    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).not.toContain('Cover plants');
    expect(el.textContent).toContain('Weather warnings are off.');
    (el.querySelector('[data-testid=warnings-off] button') as HTMLButtonElement).click();
    f.detectChanges();
    expect(setAlertsEnabled).toHaveBeenCalledWith(true);
    expect(el.textContent).toContain('Cover plants');
  });
});

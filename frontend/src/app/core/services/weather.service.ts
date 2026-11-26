import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { DailyForecast } from '../utils/weather-risk';
import { UserSettingsService } from './user-settings.service';
import { STORAGE_KEYS } from '../constants/storage-keys';
import { CityResult, StoredLocation, isLegacyFallback, resolveStoredLocation } from '../utils/location';

export interface WeatherData {
  temperature: number;
  humidity: number;
  windSpeed: number;
  cloudCover: number;
  pressure: number;
  weatherCode: number;
  conditionLabel: string;
  conditionIcon: string;
  city: string | null;
  sunrise: string; // ISO datetime
  sunset: string;  // ISO datetime
}

function weatherInfo(code: number): { label: string; icon: string } {
  if (code === 0) return { label: 'Clear sky',     icon: '☀️' };
  if (code === 1) return { label: 'Mainly clear',  icon: '🌤️' };
  if (code === 2) return { label: 'Partly cloudy', icon: '⛅' };
  if (code === 3) return { label: 'Overcast',      icon: '☁️' };
  if (code <= 48) return { label: 'Foggy',         icon: '🌫️' };
  if (code <= 55) return { label: 'Drizzle',       icon: '🌦️' };
  if (code <= 65) return { label: 'Rain',          icon: '🌧️' };
  if (code <= 77) return { label: 'Snow',          icon: '❄️' };
  if (code <= 82) return { label: 'Rain showers',  icon: '🌦️' };
  if (code <= 86) return { label: 'Snow showers',  icon: '🌨️' };
  return { label: 'Thunderstorm', icon: '⛈️' };
}

const LOCATION_KEY = STORAGE_KEYS.LOCATION;

@Injectable({ providedIn: 'root' })
export class WeatherService {
  private userSettings = inject(UserSettingsService);
  weather = signal<WeatherData | null>(null);
  forecast = signal<DailyForecast[] | null>(null);
  loading = signal(false);
  forecastLoading = signal(false);
  /** True when no location is saved, so there is nothing to fetch weather for. */
  locationMissing = signal(false);

  /** The coordinates the current weather/forecast were last requested for. */
  private lastUsed: { lat: number; lng: number } | null = null;

  constructor() {
    // Settings arrive from the server after startup, and the saved location can
    // change at any time. Fetch once settings are loaded, and again whenever the
    // saved place differs from the one last used. fetch* only write other
    // signals (read untracked here), so this cannot re-trigger itself.
    effect(() => {
      const loaded = this.userSettings.loaded();
      const saved = this.userSettings.location();
      if (!loaded) return;
      untracked(() => {
        const differs = !!saved && !isLegacyFallback(saved)
          && (!this.lastUsed || this.lastUsed.lat !== saved.lat || this.lastUsed.lng !== saved.lng);
        // `lastUsed` is null until a fetch has run with a location, so it also means "never fetched".
        if (this.locationMissing() || !this.lastUsed || differs) {
          this.fetchWeather();
          this.fetchForecast();
        }
      });
    });
  }

  private currentLocation(): StoredLocation | null {
    let cached: string | null = null;
    try {
      cached = localStorage.getItem(LOCATION_KEY);
      if (cached) {
        try {
          if (isLegacyFallback(JSON.parse(cached))) {
            localStorage.removeItem(LOCATION_KEY);
            cached = null;
          }
        } catch { /* corrupt entry: resolveStoredLocation ignores it */ }
      }
    } catch { /* storage unavailable */ }
    return resolveStoredLocation(this.userSettings.location(), cached);
  }

  /** Save a location chosen by the user and refresh weather for it. Returns false if saving failed. */
  async setLocation(loc: { lat: number; lng: number; city: string | null }): Promise<boolean> {
    const wasMissing = this.locationMissing();
    const previous = this.lastUsed;
    this.locationMissing.set(false);
    this.lastUsed = { lat: loc.lat, lng: loc.lng };
    const ok = await this.userSettings.setLocation(loc);
    if (!ok) {
      this.locationMissing.set(wasMissing);
      this.lastUsed = previous;
      return false;
    }
    localStorage.setItem(LOCATION_KEY, JSON.stringify(loc));
    await Promise.all([this.fetchWeather(), this.fetchForecast()]);
    return true;
  }

  /** Ask the device for its position and save it. Only called from a button the user taps. */
  async useDeviceLocation(): Promise<'ok' | 'denied' | 'unavailable'> {
    if (!navigator.geolocation) return 'unavailable';
    const result = await new Promise<GeolocationPosition | 'denied' | 'unavailable'>(resolve =>
      navigator.geolocation.getCurrentPosition(
        resolve,
        err => resolve(err.code === 1 ? 'denied' : 'unavailable'),
        { timeout: 8000 }
      ));
    if (typeof result === 'string') return result;
    const lat = result.coords.latitude;
    const lng = result.coords.longitude;
    const city = await this.resolveCity(lat, lng);
    return (await this.setLocation({ lat, lng, city })) ? 'ok' : 'unavailable';
  }

  /** Look up towns by name with Open-Meteo's geocoding service. */
  async searchCities(query: string, language: string): Promise<CityResult[]> {
    const q = query.trim();
    if (q.length < 2) return [];
    const res = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}` +
      `&count=6&language=${encodeURIComponent(language)}&format=json`
    );
    if (!res.ok) throw new Error('City search failed: ' + res.status);
    const data = await res.json();
    return (data.results ?? []).map((r: any): CityResult => ({
      name: r.name,
      region: r.admin1 ?? null,
      country: r.country ?? null,
      lat: r.latitude,
      lng: r.longitude,
    }));
  }

  private async resolveCity(lat: number, lng: number): Promise<string | null> {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`,
        { signal: AbortSignal.timeout(5000), headers: { 'User-Agent': 'GrowWatch/1.0 (sergiiliuk@gmail.com)' } }
      );
      if (!res.ok) return null;
      const data = await res.json();
      return (
        data.address?.city ||
        data.address?.town ||
        data.address?.village ||
        data.address?.county ||
        null
      );
    } catch {
      return null;
    }
  }

  async fetchWeather(): Promise<void> {
    const loc = this.currentLocation();
    if (!loc) {
      // Until settings have loaded we cannot know that no location is saved.
      if (this.userSettings.loaded()) {
        this.locationMissing.set(true);
        this.weather.set(null);
      }
      return;
    }
    this.locationMissing.set(false);
    this.lastUsed = { lat: loc.lat, lng: loc.lng };
    this.loading.set(true);
    try {
      const { lat, lng } = loc;

      let city: string | null = loc.city ?? null;
      if (!city) {
        city = await this.resolveCity(lat, lng);
        localStorage.setItem(LOCATION_KEY, JSON.stringify({ lat, lng, city }));
      }

      // Mirror a cache-only location to UserSettings so the backend can fetch
      // weather for the user without depending on the browser. Silent: this is
      // a background sync, not something the user just changed.
      // Never overwrite a server value, and wait until settings are loaded so a
      // stale browser copy cannot clobber a location saved from another device.
      if (this.userSettings.loaded() && !this.userSettings.location()) {
        this.userSettings.setLocation({ lat, lng, city }, true).catch(() => {/* non-fatal */});
      }

      const res = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
        `&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,cloud_cover,surface_pressure` +
        `&daily=sunrise,sunset&wind_speed_unit=ms&timezone=auto`
      );
      const data = await res.json();
      const c = data.current;
      const { label, icon } = weatherInfo(c.weather_code);

      this.weather.set({
        temperature: Math.round(c.temperature_2m),
        humidity: Math.round(c.relative_humidity_2m),
        windSpeed: Math.round(c.wind_speed_10m),
        cloudCover: c.cloud_cover,
        pressure: Math.round(c.surface_pressure),
        weatherCode: c.weather_code,
        conditionLabel: label,
        conditionIcon: icon,
        city,
        sunrise: data.daily.sunrise[0],
        sunset: data.daily.sunset[0],
      });
    } catch (err) {
      console.error('Weather fetch failed:', err);
    } finally {
      this.loading.set(false);
    }
  }

  async fetchForecast(): Promise<void> {
    const loc = this.currentLocation();
    if (!loc) {
      if (this.userSettings.loaded()) {
        this.locationMissing.set(true);
        this.forecast.set(null);
      }
      return;
    }
    this.lastUsed = { lat: loc.lat, lng: loc.lng };
    this.forecastLoading.set(true);
    try {
      const { lat, lng } = loc;
      const res = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
        `&daily=temperature_2m_min,temperature_2m_max,wind_speed_10m_max,weather_code` +
        `&wind_speed_unit=ms&forecast_days=3&timezone=auto`
      );
      const data = await res.json();
      const days: DailyForecast[] = (data.daily?.time ?? []).map((date: string, i: number) => {
        const code = data.daily.weather_code[i];
        const { label, icon } = weatherInfo(code);
        return {
          date,
          weatherCode: code,
          conditionLabel: label,
          conditionIcon: icon,
          tempMin: data.daily.temperature_2m_min[i],
          tempMax: data.daily.temperature_2m_max[i],
          windMax: data.daily.wind_speed_10m_max[i],
        };
      });
      this.forecast.set(days);
    } catch (err) {
      console.error('Forecast fetch failed:', err);
    } finally {
      this.forecastLoading.set(false);
    }
  }
}

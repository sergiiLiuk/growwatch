import { describe, expect, it } from 'vitest';
import { weatherInfo } from './weather.service';

describe('weatherInfo', () => {
  it('returns translation keys', () => {
    expect(weatherInfo(0)).toEqual({ labelKey: 'weather.code.clear', icon: '☀️' });
    expect(weatherInfo(45).labelKey).toBe('weather.code.fog');
    expect(weatherInfo(63).labelKey).toBe('weather.code.rain');
    expect(weatherInfo(95).labelKey).toBe('weather.code.thunder');
  });
});

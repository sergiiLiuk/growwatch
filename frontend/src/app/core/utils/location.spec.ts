import { describe, expect, it } from 'vitest';
import { cityLabel, isLegacyFallback, resolveStoredLocation } from './location';

describe('resolveStoredLocation', () => {
  const server = { lat: 56.15, lng: 10.2, city: 'Aarhus' };
  const cached = JSON.stringify({ lat: 55.4, lng: 10.39, city: 'Odense' });

  it('prefers the server location', () => {
    expect(resolveStoredLocation(server, cached)).toEqual(server);
  });

  it('falls back to the cached location', () => {
    expect(resolveStoredLocation(null, cached)).toEqual({ lat: 55.4, lng: 10.39, city: 'Odense' });
  });

  it('returns null when there is neither', () => {
    expect(resolveStoredLocation(null, null)).toBeNull();
  });

  it('treats the old Copenhagen fallback as no location, from either source', () => {
    const legacy = { lat: 55.68, lng: 12.57, city: 'Copenhagen' };
    expect(isLegacyFallback(legacy)).toBe(true);
    expect(isLegacyFallback(server)).toBe(false);
    expect(resolveStoredLocation(legacy, null)).toBeNull();
    expect(resolveStoredLocation(null, JSON.stringify(legacy))).toBeNull();
    expect(resolveStoredLocation(legacy, cached)).toEqual({ lat: 55.4, lng: 10.39, city: 'Odense' });
  });

  it('ignores a corrupt or incomplete cache entry', () => {
    expect(resolveStoredLocation(null, 'not json')).toBeNull();
    expect(resolveStoredLocation(null, JSON.stringify({ lat: 55.4 }))).toBeNull();
    expect(resolveStoredLocation(null, JSON.stringify({ lat: 'a', lng: 'b' }))).toBeNull();
  });
});

describe('cityLabel', () => {
  it('joins the parts that exist', () => {
    expect(cityLabel({ name: 'Aarhus', region: 'Central Jutland', country: 'Denmark', lat: 0, lng: 0 }))
      .toBe('Aarhus, Central Jutland, Denmark');
    expect(cityLabel({ name: 'Aarhus', region: null, country: 'Denmark', lat: 0, lng: 0 })).toBe('Aarhus, Denmark');
  });
});

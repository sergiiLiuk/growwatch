import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browserLocale, rememberDeviceLocale, storedDeviceLocale } from './device-locale';

describe('device locale', () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([['da-DK', 'da'], ['en-US', 'en'], ['de-DE', 'en'], ['uk', 'en'], ['', 'en'], ['nb-NO', 'nb'], ['nn-NO', 'nb'], ['no', 'nb'], ['sv-SE', 'sv'], ['fi-FI', 'en']])('browser %s gives %s', (language, expected) => {
    vi.stubGlobal('navigator', { language });
    expect(browserLocale()).toBe(expected);
  });

  it('remembers the choice and ignores unknown values', () => {
    expect(storedDeviceLocale()).toBeNull();
    rememberDeviceLocale('da');
    expect(storedDeviceLocale()).toBe('da');
    store.set('growwatch-lang', 'fr');
    expect(storedDeviceLocale()).toBeNull();
  });
});

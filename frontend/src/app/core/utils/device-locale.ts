import { STORAGE_KEYS } from '../constants/storage-keys';

/**
 * Every language the app offers, named in its own language. The sign-in switch and
 * Settings read this list; a new language needs a line here and public/i18n/<code>.json
 * (plus backend emails and notifications).
 */
export const LANGUAGES = [
  { code: 'en', label: 'English', flag: '🇬🇧' },
  { code: 'da', label: 'Dansk', flag: '🇩🇰' },
] as const;

export type Locale = typeof LANGUAGES[number]['code'];
export const SUPPORTED_LOCALES: readonly Locale[] = LANGUAGES.map(l => l.code);

export const isLocale = (v: unknown): v is Locale => (SUPPORTED_LOCALES as readonly unknown[]).includes(v);

/** The language chosen on this device (the sign-in switch or Settings), or null. */
export function storedDeviceLocale(): Locale | null {
  try {
    const v = localStorage.getItem(STORAGE_KEYS.LANGUAGE);
    return isLocale(v) ? v : null;
  } catch {
    return null;
  }
}

export function rememberDeviceLocale(locale: Locale): void {
  try { localStorage.setItem(STORAGE_KEYS.LANGUAGE, locale); } catch { /* storage unavailable */ }
}

/** The browser's language when the app has it, else English. */
export function browserLocale(): Locale {
  const browser = (navigator.language ?? '').slice(0, 2).toLowerCase();
  return isLocale(browser) ? browser : 'en';
}

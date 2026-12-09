import { STORAGE_KEYS } from '../constants/storage-keys';

/**
 * Every language the app offers, named in its own language. The sign-in switch and
 * Settings read this list; a new language needs a line here and public/i18n/<code>.json
 * (plus backend emails and notifications).
 */
export const LANGUAGES = [
  { code: 'en', label: 'English', flag: '🇬🇧' },
  { code: 'da', label: 'Dansk', flag: '🇩🇰' },
  { code: 'nb', label: 'Norsk', flag: '🇳🇴' },
  { code: 'sv', label: 'Svenska', flag: '🇸🇪' },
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

/** Norwegian browsers say nb, nn or no; the app's Norwegian is Bokmål (nb). */
const LOCALE_ALIASES: Record<string, Locale> = { no: 'nb', nn: 'nb' };

/** Number and date formats for each language. */
const INTL_LOCALES: Record<Locale, string> = { en: 'en-GB', da: 'da-DK', nb: 'nb-NO', sv: 'sv-SE' };
export const intlLocale = (lang: string): string => INTL_LOCALES[lang as Locale] ?? 'en-GB';

/** The browser's language when the app has it, else English. */
export function browserLocale(): Locale {
  const browser = (navigator.language ?? '').slice(0, 2).toLowerCase();
  const code = LOCALE_ALIASES[browser] ?? browser;
  return isLocale(code) ? code : 'en';
}

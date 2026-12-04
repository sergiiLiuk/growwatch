/** Choices shared by the Settings list and its sub-pages. */

export const LOCALE_OPTIONS = [
  { code: 'en', label: 'English', flag: '🇬🇧' },
  { code: 'da', label: 'Dansk', flag: '🇩🇰' },
] as const;

export const FROST_OPTIONS = Array.from({ length: 11 }, (_, i) => i - 5); // -5..5 °C
export const HEAT_OPTIONS = Array.from({ length: 11 }, (_, i) => 28 + i); // 28..38 °C
export const WIND_OPTIONS = [5, 8, 10, 12, 14, 17, 20, 25, 30]; // m/s: light breeze through severe gale

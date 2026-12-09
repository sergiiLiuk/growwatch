/** Languages the backend writes in (emails, push notifications). Keep in step with the frontend's LANGUAGES. */
export type AppLocale = 'en' | 'da' | 'nb' | 'sv';

/** English, Norwegian or Swedish only when the user chose it; everything else gets Danish (the original default). */
export function appLocale(locale: string | null | undefined): AppLocale {
    if (locale === 'en') return 'en';
    if (locale === 'nb' || locale === 'no' || locale === 'nn') return 'nb';
    if (locale === 'sv') return 'sv';
    return 'da';
}

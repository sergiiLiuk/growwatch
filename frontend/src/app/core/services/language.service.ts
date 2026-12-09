import { DestroyRef, Injectable, inject } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import dayjs from 'dayjs';
import 'dayjs/locale/da';
import 'dayjs/locale/nb';
import 'dayjs/locale/sv';

/** dayjs month/weekday names and the page language follow the app language. */
export function applyLanguage(lang: string): void {
  dayjs.locale(lang === 'da' || lang === 'nb' || lang === 'sv' ? lang : 'en');
  document.documentElement.lang = lang;
}

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private transloco = inject(TranslocoService);

  constructor() {
    applyLanguage(this.transloco.getActiveLang());
    const sub = this.transloco.langChanges$.subscribe(applyLanguage);
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }
}

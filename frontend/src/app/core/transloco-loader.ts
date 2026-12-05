import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Translation, TranslocoLoader } from '@jsverse/transloco';
import { environment } from '../../environments/environment';

/**
 * Loads /i18n/<lang>.json. The app version (package version + commit on deployed builds) is added
 * to the URL, so a new deploy never pairs new code with a cached old translation file
 * (which shows raw keys such as "sow.setup.question").
 */
@Injectable({ providedIn: 'root' })
export class HttpTranslocoLoader implements TranslocoLoader {
  private http = inject(HttpClient);
  getTranslation(lang: string) {
    return this.http.get<Translation>(`/i18n/${lang}.json`, { params: { v: environment.appVersion } });
  }
}

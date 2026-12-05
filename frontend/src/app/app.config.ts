import { ApplicationConfig, ErrorHandler, inject, isDevMode, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding, withRouterConfig } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideServiceWorker } from '@angular/service-worker';
import { provideTransloco } from '@jsverse/transloco';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { AuthService } from './core/services/auth.service';
import { MonitoringErrorHandler } from './core/services/monitoring';
import { LanguageService } from './core/services/language.service';
import { UserSettingsService } from './core/services/user-settings.service';
import { HttpTranslocoLoader } from './core/transloco-loader';
import { Locale, SUPPORTED_LOCALES, browserLocale, storedDeviceLocale } from './core/utils/device-locale';

import { routes } from './app.routes';

export { SUPPORTED_LOCALES };
export type { Locale };

/** This device's choice, else the browser's language, else English. */
function detectInitialLocale(): Locale {
  return storedDeviceLocale() ?? browserLocale();
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useClass: MonitoringErrorHandler },
    provideRouter(routes, withComponentInputBinding(), withRouterConfig({ canceledNavigationResolution: 'computed' })),
    provideHttpClient(withInterceptors([authInterceptor])),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
    provideTransloco({
      config: {
        availableLangs: [...SUPPORTED_LOCALES],
        defaultLang: detectInitialLocale(),
        fallbackLang: 'en',
        reRenderOnLangChange: true,
        prodMode: !isDevMode(),
      },
      loader: HttpTranslocoLoader,
    }),
    // Block bootstrap until per-user settings are loaded — avoids a flash of
    // default values on the first paint after a refresh. If the user isn't
    // logged in, this resolves immediately.
    provideAppInitializer(() => {
      const auth = inject(AuthService);
      const settings = inject(UserSettingsService);
      if (!auth.isAuthenticated()) return Promise.resolve();
      return settings.loadFromBackend();
    }),
    provideAppInitializer(() => {
      inject(LanguageService);
    }),
  ],
};

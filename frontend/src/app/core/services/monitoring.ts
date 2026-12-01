import { ErrorHandler, Injectable, InjectionToken, Injector, inject } from '@angular/core';
import type { ErrorEvent } from '@sentry/browser';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';
import { isBackendKey } from '../utils/error-key';

/** Sentry DSN for browser error reports; empty disables reporting. */
export const MONITORING_DSN = new InjectionToken<string>('MONITORING_DSN', {
  providedIn: 'root',
  factory: () => environment.sentryDsn,
});

/** Messages that are translation keys are shown to the user; they are not faults. */
export function isUserFacingError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : '';
  return isBackendKey(message);
}

const EMAIL = /[^\s@"'<>]+@[^\s@"'<>]+\.[a-z]{2,}/gi;
const maskEmails = (text: string): string => text.replace(EMAIL, '[email]');

/** Strips personal data from an event before it leaves the browser: keeps only user.id, no breadcrumbs, headers or cookies, emails masked. */
export function scrubBrowserEvent<T extends ErrorEvent>(event: T): T {
  if (event.user) event.user = event.user.id ? { id: event.user.id } : {};
  delete event.breadcrumbs;
  if (event.request) {
    if (event.request.url) event.request.url = event.request.url.split(/[?#]/)[0];
    delete event.request.headers;
    delete event.request.cookies;
  }
  if (event.message) event.message = maskEmails(event.message);
  for (const value of event.exception?.values ?? []) {
    if (value.value) value.value = maskEmails(value.value);
  }
  return event;
}

type SentryLike = Pick<typeof import('./sentry-lazy'), 'captureException' | 'setUser'>;

/** Logs every error; with a DSN, also reports unexpected ones to Sentry (loaded on first use). */
@Injectable()
export class MonitoringErrorHandler implements ErrorHandler {
  private dsn = inject(MONITORING_DSN);
  private injector = inject(Injector);
  private sentry: Promise<SentryLike> | null = null;

  handleError(error: unknown): void {
    console.error(error);
    if (!this.dsn || isUserFacingError(error)) return;
    this.loadSentry()
      .then(sentry => {
        const id = this.injector.get(AuthService, null)?.user()?.userId;
        sentry.setUser(id ? { id } : null);
        sentry.captureException(error);
      })
      .catch(() => { /* reporting must never break the app */ });
  }

  /** Seam for tests: the lazy chunk import. */
  protected importSentry(): Promise<typeof import('./sentry-lazy')> {
    return import('./sentry-lazy');
  }

  protected loadSentry(): Promise<SentryLike> {
    this.sentry ??= this.importSentry().then(sentry => {
      // No tracesSampleRate on purpose: any numeric value enables tracing.
      sentry.init({
        dsn: this.dsn,
        environment: environment.production ? 'production' : 'development',
        sendDefaultPii: false,
        defaultIntegrations: false,
        integrations: [sentry.linkedErrorsIntegration(), sentry.dedupeIntegration()],
        maxBreadcrumbs: 0,
        beforeBreadcrumb: () => null,
        beforeSend: scrubBrowserEvent,
      });
      return sentry;
    });
    return this.sentry;
  }
}

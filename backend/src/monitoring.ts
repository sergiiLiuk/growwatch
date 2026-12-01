import * as Sentry from '@sentry/node';
import type { ErrorEvent } from '@sentry/node';

/** Messages that are translation keys (e.g. `auth.invalidPassword`) are shown to users; they are not faults. */
const KEY_PATTERN = /^[a-z]+\.[a-zA-Z.]+$/;
const EXPECTED_MESSAGES = new Set(['Unauthorized', 'Forbidden: superuser only']);
const EXPECTED_CODES = new Set(['GRAPHQL_VALIDATION_FAILED', 'GRAPHQL_PARSE_FAILED', 'BAD_USER_INPUT']);

let enabled = false;

export function monitoringEnabled(): boolean {
    return enabled;
}

/** Test hook: forget a previous init. */
export function _resetMonitoringForTests(): void {
    enabled = false;
}

export function isExpectedError(err: unknown, code?: string): boolean {
    if (code && EXPECTED_CODES.has(code)) return true;
    const message = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
    return KEY_PATTERN.test(message) || EXPECTED_MESSAGES.has(message);
}

const EMAIL = /[^\s@"'<>]+@[^\s@"'<>]+\.[a-z]{2,}/gi;
const ALLOWED_HEADERS = new Set(['user-agent', 'content-type']);

/** Remove personal data before an event leaves the server. Only the internal user id is kept. */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
    if (event.user) event.user = event.user.id ? { id: event.user.id } : {};
    delete (event as any).breadcrumbs;
    if (event.message) event.message = event.message.replace(EMAIL, '[email]');
    for (const v of event.exception?.values ?? []) {
        if (v.value) v.value = v.value.replace(EMAIL, '[email]');
    }
    if (event.request) {
        delete event.request.data;
        delete event.request.cookies;
        if (event.request.headers) {
            event.request.headers = Object.fromEntries(
                Object.entries(event.request.headers as Record<string, string>).filter(([k]) => ALLOWED_HEADERS.has(k.toLowerCase())),
            );
        }
    }
    return event;
}

/** Start Sentry when SENTRY_DSN is set; otherwise monitoring stays off. Call once at boot. */
export function initMonitoring(): void {
    const dsn = process.env.SENTRY_DSN;
    if (!dsn || enabled) return;
    Sentry.init({
        dsn,
        environment: process.env.NODE_ENV ?? 'development',
        sendDefaultPii: false,
        maxBreadcrumbs: 0,
        beforeBreadcrumb: () => null,
        // Exit on unhandled rejections like Node's default, so the host restarts a broken process.
        integrations: defaults => defaults.map(i => (i.name === 'OnUnhandledRejection' ? Sentry.onUnhandledRejectionIntegration({ mode: 'strict' }) : i)),
        beforeSend: event => scrubEvent(event),
    });
    enabled = true;
    console.log('🛰️  Error monitoring on (Sentry)');
}

/** Report an unexpected error. No-op without a DSN or for user-facing errors. */
export function reportError(err: unknown, extra?: Record<string, unknown>, code?: string): void {
    if (!enabled || isExpectedError(err, code)) return;
    Sentry.captureException(err, extra ? { extra } : undefined);
}

/** Apollo Server 3 plugin: report resolver errors that are not user-facing. */
export function monitoringPlugin() {
    return {
        async requestDidStart() {
            // Parse/validation errors arrive before execution; only resolver errors are reported.
            let executing = false;
            return {
                async executionDidStart() {
                    executing = true;
                },
                async didEncounterErrors(rc: any) {
                    if (!executing) return;
                    for (const e of rc.errors ?? []) {
                        reportError(e.originalError ?? e, {
                            operation: rc.operationName ?? null,
                            userId: rc.context?.user?.userId ?? null,
                            path: e.path?.join('.') ?? null,
                        }, e.extensions?.code);
                    }
                },
            };
        },
    };
}

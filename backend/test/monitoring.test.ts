import { beforeEach, describe, expect, it, vi } from 'vitest';

const { captureException, init } = vi.hoisted(() => ({ captureException: vi.fn(), init: vi.fn() }));
vi.mock('@sentry/node', () => ({ init, captureException, setupExpressErrorHandler: vi.fn(), onUnhandledRejectionIntegration: vi.fn(() => ({ name: 'OnUnhandledRejection' })) }));

import * as sentry from '@sentry/node';
import { monitoringPlugin, isExpectedError, reportError, initMonitoring, scrubEvent, monitoringEnabled, _resetMonitoringForTests } from '../src/monitoring';

describe('isExpectedError', () => {
    it.each(['auth.featureNotIncluded', 'plant.notFound', 'reminder.invalidTime', 'Unauthorized', 'Forbidden: superuser only'])(
        'treats %s as expected', msg => expect(isExpectedError(new Error(msg))).toBe(true));
    it.each([new TypeError("Cannot read properties of undefined (reading 'x')"), new Error('connect ECONNREFUSED 127.0.0.1:27017'), new Error('Invalid tier')])(
        'treats %s as unexpected', err => expect(isExpectedError(err)).toBe(false));
    it('treats GraphQL validation and input codes as expected', () => {
        expect(isExpectedError(new Error('x'), 'GRAPHQL_VALIDATION_FAILED')).toBe(true);
        expect(isExpectedError(new Error('x'), 'GRAPHQL_PARSE_FAILED')).toBe(true);
        expect(isExpectedError(new Error('x'), 'BAD_USER_INPUT')).toBe(true);
    });
});

describe('reportError', () => {
    beforeEach(() => { captureException.mockClear(); init.mockClear(); _resetMonitoringForTests(); delete process.env.SENTRY_DSN; });

    it('does nothing without SENTRY_DSN', () => {
        initMonitoring();
        expect(init).not.toHaveBeenCalled();
        expect(monitoringEnabled()).toBe(false);
        reportError(new TypeError('boom'));
        expect(captureException).not.toHaveBeenCalled();
    });

    it('reports unexpected errors and skips expected ones when a DSN is set', () => {
        process.env.SENTRY_DSN = 'https://key@o1.ingest.de.sentry.io/1';
        initMonitoring();
        expect(init).toHaveBeenCalledTimes(1);
        expect(init.mock.calls[0][0]).toMatchObject({ sendDefaultPii: false, maxBreadcrumbs: 0 });
        expect(init.mock.calls[0][0].tracesSampleRate).toBeUndefined();
        expect(init.mock.calls[0][0].beforeBreadcrumb()).toBeNull();
        const names = init.mock.calls[0][0].integrations([{ name: 'Other' }, { name: 'OnUnhandledRejection' }]);
        expect(names.map((i: any) => i.name)).toEqual(['Other', 'OnUnhandledRejection']);
        expect(sentry.onUnhandledRejectionIntegration).toHaveBeenCalledWith({ mode: 'strict' });
        reportError(new Error('auth.invalidPassword'));
        expect(captureException).not.toHaveBeenCalled();
        reportError(new TypeError('boom'), { where: 'test' });
        expect(captureException).toHaveBeenCalledTimes(1);
        expect(captureException.mock.calls[0][1]).toEqual({ extra: { where: 'test' } });
    });
});

describe('scrubEvent', () => {
    it('removes email, IP, authorization, cookies and request body', () => {
        const e: any = scrubEvent({
            user: { id: 'u1', email: 'a@b.c', ip_address: '1.2.3.4' },
            request: { data: '{"password":"x"}', cookies: { a: '1' }, headers: { authorization: 'Bearer t', 'user-agent': 'ua' } },
        } as any);
        expect(e.user).toEqual({ id: 'u1' });
        expect(e.request.data).toBeUndefined();
        expect(e.request.cookies).toBeUndefined();
        expect(e.request.headers).toEqual({ 'user-agent': 'ua' });
    });
});

describe('scrubEvent extras', () => {
    it('keeps only allowlisted headers, drops breadcrumbs, masks emails', () => {
        const e: any = scrubEvent({
            message: 'failed for a@b.dk',
            breadcrumbs: [{ message: 'x' }],
            exception: { values: [{ value: 'E11000 duplicate key error collection: users index: email_1 dup key: { email: "jane@example.com" }' }] },
            request: { headers: { 'X-Proxy-Secret': 's', 'x-cron-secret': 'c', 'User-Agent': 'ua', 'content-type': 'application/json' } },
        } as any);
        expect(e.request.headers).toEqual({ 'User-Agent': 'ua', 'content-type': 'application/json' });
        expect(e.breadcrumbs).toBeUndefined();
        expect(e.message).toBe('failed for [email]');
        expect(e.exception.values[0].value).not.toContain('jane@example.com');
        expect(e.exception.values[0].value).toContain('[email]');
    });
});

describe('monitoringPlugin', () => {
    beforeEach(() => { captureException.mockClear(); _resetMonitoringForTests(); process.env.SENTRY_DSN = 'https://k@o1.ingest.de.sentry.io/1'; initMonitoring(); });
    const start = async () => (await monitoringPlugin().requestDidStart()) as any;
    const rc = (errors: any[]) => ({ errors, operationName: 'Op', context: { user: { userId: 'u1' } } });

    it('ignores errors before execution starts', async () => {
        const l = await start();
        await l.didEncounterErrors(rc([{ originalError: new TypeError('x'), extensions: {} }]));
        expect(captureException).not.toHaveBeenCalled();
    });
    it('reports resolver errors after execution starts', async () => {
        const l = await start();
        await l.executionDidStart();
        await l.didEncounterErrors(rc([{ originalError: new TypeError('x'), path: ['me', 'x'], extensions: {} }]));
        expect(captureException).toHaveBeenCalledTimes(1);
        expect(captureException.mock.calls[0][1]).toEqual({ extra: { operation: 'Op', userId: 'u1', path: 'me.x' } });
    });
    it('skips user-facing errors', async () => {
        const l = await start();
        await l.executionDidStart();
        await l.didEncounterErrors(rc([{ originalError: new Error('auth.invalidPassword'), path: ['login'], extensions: {} }]));
        expect(captureException).not.toHaveBeenCalled();
    });
});

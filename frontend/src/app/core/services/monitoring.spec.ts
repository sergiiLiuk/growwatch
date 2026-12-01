import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MONITORING_DSN, MonitoringErrorHandler, isUserFacingError, scrubBrowserEvent } from './monitoring';
import { AuthService } from './auth.service';

describe('isUserFacingError', () => {
  it('recognises translation-key messages', () => {
    expect(isUserFacingError(new Error('auth.invalidPassword'))).toBe(true);
    expect(isUserFacingError(new TypeError('x is undefined'))).toBe(false);
    expect(isUserFacingError('plain string')).toBe(false);
  });
});

describe('scrubBrowserEvent', () => {
  it('masks emails, reduces user to id and drops breadcrumbs and request details', () => {
    const event: any = {
      message: 'failed for a.b@example.com',
      exception: { values: [{ type: 'Error', value: 'bad user x@y.dk here' }] },
      user: { id: 'u1', email: 'a@b.com', ip_address: '1.2.3.4' },
      breadcrumbs: [{ message: 'click' }],
      request: { url: 'https://x/p?token=abc#frag', headers: { cookie: 'a=b' }, cookies: { a: 'b' } },
    };
    const out: any = scrubBrowserEvent(event);
    expect(out.message).toBe('failed for [email]');
    expect(out.exception.values[0].value).toBe('bad user [email] here');
    expect(out.user).toEqual({ id: 'u1' });
    expect(out.breadcrumbs).toBeUndefined();
    expect(out.request.url).toBe('https://x/p');
    expect(out.request.headers).toBeUndefined();
    expect(out.request.cookies).toBeUndefined();
  });

  it('leaves an event without user or request intact', () => {
    expect(scrubBrowserEvent({ message: 'plain' } as any)).toEqual({ message: 'plain' });
  });
});

describe('MonitoringErrorHandler', () => {
  const setup = (dsn: string) => {
    TestBed.configureTestingModule({
      providers: [
        MonitoringErrorHandler,
        { provide: MONITORING_DSN, useValue: dsn },
        { provide: AuthService, useValue: { user: signal({ userId: 'u1' }) } },
      ],
    });
    const h = TestBed.inject(MonitoringErrorHandler);
    const load = vi.spyOn(h as any, 'loadSentry').mockResolvedValue({ captureException: vi.fn(), setUser: vi.fn() });
    return { h, load };
  };
  beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it('does not load Sentry without a DSN', () => {
    const { h, load } = setup('');
    h.handleError(new TypeError('boom'));
    expect(load).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
  });

  it('does not report user-facing errors', () => {
    const { h, load } = setup('https://k@o1.ingest.de.sentry.io/1');
    h.handleError(new Error('plant.notFound'));
    expect(load).not.toHaveBeenCalled();
  });

  it('reports unexpected errors with only the user id', async () => {
    const { h, load } = setup('https://k@o1.ingest.de.sentry.io/1');
    const err = new TypeError('boom');
    h.handleError(err);
    const sentry = await load.mock.results[0].value;
    expect(sentry.setUser).toHaveBeenCalledWith({ id: 'u1' });
    expect(sentry.captureException).toHaveBeenCalledWith(err);
  });
});

describe('MonitoringErrorHandler with the real loader', () => {
  const sentryMock = {
    init: vi.fn(),
    captureException: vi.fn(),
    setUser: vi.fn(),
    linkedErrorsIntegration: vi.fn(() => ({ name: 'LinkedErrors' })),
    dedupeIntegration: vi.fn(() => ({ name: 'Dedupe' })),
  };

  const setup = (user: unknown) => {
    TestBed.configureTestingModule({
      providers: [
        MonitoringErrorHandler,
        { provide: MONITORING_DSN, useValue: 'https://k@o1.ingest.de.sentry.io/1' },
        { provide: AuthService, useValue: { user: signal(user) } },
      ],
    });
    const h = TestBed.inject(MonitoringErrorHandler);
    vi.spyOn(h as any, 'importSentry').mockResolvedValue(sentryMock);
    return h;
  };
  const flush = () => new Promise(r => setTimeout(r, 0));

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    Object.values(sentryMock).forEach(m => m.mockClear());
  });
  afterEach(() => vi.restoreAllMocks());

  it('initialises Sentry once with privacy options and no tracing', async () => {
    const h = setup({ userId: 'u1' });
    h.handleError(new TypeError('a'));
    h.handleError(new TypeError('b'));
    await flush();
    expect(sentryMock.init).toHaveBeenCalledTimes(1);
    const opts = sentryMock.init.mock.calls[0][0];
    expect(opts).toEqual(expect.objectContaining({ defaultIntegrations: false, sendDefaultPii: false, maxBreadcrumbs: 0 }));
    expect('tracesSampleRate' in opts).toBe(false);
    expect(sentryMock.captureException).toHaveBeenCalledTimes(2);
  });

  it('clears the user when signed out', async () => {
    const h = setup(null);
    h.handleError(new TypeError('a'));
    await flush();
    expect(sentryMock.setUser).toHaveBeenCalledWith(null);
  });
});

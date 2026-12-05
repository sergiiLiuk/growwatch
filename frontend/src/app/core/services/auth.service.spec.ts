import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';
import { STORAGE_KEYS } from '../constants/storage-keys';
import { ToastService } from './toast.service';
import { SESSION_ENDED_EVENT } from './graphql-client.service';

describe('AuthService device sign-in flag', () => {
  let store: Map<string, string>;

  const jwt = (exp: number) =>
    `x.${btoa(JSON.stringify({ userId: 'u1', email: 'a@b.dk', role: 'user', exp }))}.y`;

  beforeEach(() => {
    // The test runner's Node exposes a broken global localStorage; use an in-memory one.
    store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    });
    // refreshMe() runs after a restored session; keep it off the network.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: async () => ({}) }));
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: TranslocoService, useValue: { getActiveLang: () => 'en' } },
      ],
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('sets the flag when a still-valid token is restored', () => {
    store.set(STORAGE_KEYS.TOKEN, jwt(Math.floor(Date.now() / 1000) + 3600));
    TestBed.inject(AuthService);
    expect(store.get(STORAGE_KEYS.HAS_SIGNED_IN)).toBe('1');
  });

  it('signs out and goes to Login when the server ends the session (e.g. account deleted)', async () => {
    store.set(STORAGE_KEYS.TOKEN, jwt(Math.floor(Date.now() / 1000) + 3600));
    const toast = { error: vi.fn() };
    TestBed.overrideProvider(ToastService, { useValue: toast });
    const auth = TestBed.inject(AuthService);
    expect(auth.isAuthenticated()).toBe(true);
    window.dispatchEvent(new Event(SESSION_ENDED_EVENT));
    expect(auth.isAuthenticated()).toBe(false);
    expect(store.has(STORAGE_KEYS.TOKEN)).toBe(false);
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/login']);
    expect(toast.error).toHaveBeenCalledWith('auth.sessionEnded');
  });

  it('signs out when refreshing the account answers Unauthorized', async () => {
    store.set(STORAGE_KEYS.TOKEN, jwt(Math.floor(Date.now() / 1000) + 3600));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: async () => ({ errors: [{ message: 'Unauthorized' }] }) }));
    TestBed.overrideProvider(ToastService, { useValue: { error: vi.fn() } });
    const auth = TestBed.inject(AuthService);
    await auth.refreshMe();
    expect(auth.isAuthenticated()).toBe(false);
  });

  it('does not set the flag for an expired token', () => {
    store.set(STORAGE_KEYS.TOKEN, jwt(Math.floor(Date.now() / 1000) - 3600));
    TestBed.inject(AuthService);
    expect(store.has(STORAGE_KEYS.HAS_SIGNED_IN)).toBe(false);
  });

  it('keeps the flag on logout while clearing the session', () => {
    store.set(STORAGE_KEYS.TOKEN, jwt(Math.floor(Date.now() / 1000) + 3600));
    const auth = TestBed.inject(AuthService);
    auth.logout();
    expect(store.get(STORAGE_KEYS.HAS_SIGNED_IN)).toBe('1');
    expect(store.has(STORAGE_KEYS.TOKEN)).toBe(false);
  });
});

describe('AuthService features', () => {
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      json: async () => ({
        data: { login: { token: 't', email: 'a@b.dk', role: 'user', userId: 'u1', subscriptionTier: 'pro', emailVerified: true, features: ['ai'] } },
      }),
    }));
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: TranslocoService, useValue: { getActiveLang: () => 'en' } },
      ],
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('has no features before sign-in', () => {
    expect(TestBed.inject(AuthService).hasFeature('ai')).toBe(false);
  });

  it('takes features from the login response and stores them', async () => {
    const auth = TestBed.inject(AuthService);
    await auth.login('a@b.dk', 'pw');
    expect(auth.hasFeature('ai')).toBe(true);
    expect(auth.hasFeature('photos')).toBe(false);
    expect(JSON.parse(store.get(STORAGE_KEYS.FEATURES)!)).toEqual(['ai']);
  });

  it('clears features on logout', async () => {
    const auth = TestBed.inject(AuthService);
    await auth.login('a@b.dk', 'pw');
    auth.logout();
    expect(auth.hasFeature('ai')).toBe(false);
    expect(store.has(STORAGE_KEYS.FEATURES)).toBe(false);
  });

  it('seeds features from storage only when a valid session is restored', () => {
    store.set(STORAGE_KEYS.TOKEN, `x.${btoa(JSON.stringify({ userId: 'u1', email: 'a@b.dk', role: 'user', exp: Math.floor(Date.now() / 1000) + 3600 }))}.y`);
    store.set(STORAGE_KEYS.FEATURES, JSON.stringify(['ai']));
    expect(TestBed.inject(AuthService).hasFeature('ai')).toBe(true);
  });

  it('ignores stored features without a session', () => {
    store.set(STORAGE_KEYS.FEATURES, JSON.stringify(['ai']));
    expect(TestBed.inject(AuthService).hasFeature('ai')).toBe(false);
  });
});

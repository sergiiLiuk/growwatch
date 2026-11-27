import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';
import { STORAGE_KEYS } from '../constants/storage-keys';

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
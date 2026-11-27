import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authGuard } from './auth.guard';
import { AuthService } from '../services/auth.service';
import { STORAGE_KEYS } from '../constants/storage-keys';

describe('authGuard', () => {
  let signedIn: boolean;

  beforeEach(() => {
    // The test runner's Node exposes a broken global localStorage; use an in-memory one.
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    });
    signedIn = false;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { isAuthenticated: () => signedIn } },
      ],
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  const run = () => TestBed.runInInjectionContext(() => authGuard({} as any, {} as any));
  const url = (result: unknown) => TestBed.inject(Router).serializeUrl(result as UrlTree);

  it('lets a signed-in user through', () => {
    signedIn = true;
    expect(run()).toBe(true);
  });

  it('sends a device that has never signed in to /register', () => {
    expect(url(run())).toBe('/register');
  });

  it('sends a device that has signed in before to /login', () => {
    localStorage.setItem(STORAGE_KEYS.HAS_SIGNED_IN, '1');
    expect(url(run())).toBe('/login');
  });
});
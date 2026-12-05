import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UsageService, pageEvent } from './usage.service';

describe('pageEvent', () => {
  it('maps URLs to page types without ids', () => {
    expect(pageEvent('/')).toBe('page.home');
    expect(pageEvent('/plants/abc123')).toBe('page.plant');
    expect(pageEvent('/plants/new?crop=TOMATO')).toBe('page.addPlanting');
    expect(pageEvent('/calendar?view=sow')).toBe('page.sow');
    expect(pageEvent('/calendar')).toBe('page.calendar');
    expect(pageEvent('/settings/location')).toBe('page.settings');
    expect(pageEvent('/admin')).toBeNull();
    expect(pageEvent('/login')).toBeNull();
  });
});

describe('UsageService', () => {
  const fetchMock = vi.fn(async () => ({ ok: true }));
  let token: string | null = 't';
  beforeEach(() => {
    token = 't';
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('localStorage', { getItem: () => token });
  });
  afterEach(() => { vi.unstubAllGlobals(); fetchMock.mockClear(); });

  it('batches events into one request with the token, and counts a repeated page once', () => {
    const s = TestBed.inject(UsageService);
    s.page('page.home');
    s.page('page.home');
    s.track('home.taskDone');
    s.flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer t');
    expect(init.keepalive).toBe(true);
    expect(JSON.parse(init.body as string).variables.e).toEqual(['page.home', 'home.taskDone']);
    s.flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('records nothing when signed out', () => {
    token = null;
    const s = TestBed.inject(UsageService);
    s.track('page.home');
    s.flush();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
